using System.Collections.Concurrent;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Scada.Server.Database;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Communication;
using Scada.Server.Modules.Communication.Modbus;
using Scada.Server.Modules.Equipment;
using Scada.Server.Modules.EquipmentControl;
using Scada.Server.Modules.EquipmentControl.Writing;
using Scada.Server.Modules.Points;
using Scada.Server.Tests.Database;
using Scada.Server.Tests.Licensing;

namespace Scada.Server.Tests.EquipmentControl;

/// <summary>需要 PostgreSQL：設定 SCADA_SITE_TEST_CONNECTION 時執行。設備沒有回饋或回應緩慢時，其他命令不必等待。</summary>
public sealed class ControlQueuePostgresTests
{
    private static readonly TimeSpan Prompt = TimeSpan.FromSeconds(4);

    [SkippableFact]
    public async Task WaitingForFeedbackDoesNotDelayOtherCommands()
    {
        await using Bench bench = await Bench.CreateAsync();
        bench.Field.Silent.Add(bench.Fan);
        Task<EquipmentControlAudit> waiting = bench.SendAsync(bench.Fan, 1);

        // 同一台設備的另一點，以及另一台設備
        EquipmentControlAudit[] others = await Task.WhenAll(bench.SendAsync(bench.Damper, 1), bench.SendAsync(bench.Pump, 0))
            .WaitAsync(Prompt);

        Assert.All(others, audit => Assert.Equal(("written", "confirmed"), (audit.Outcome, audit.Feedback)));
        Assert.False(waiting.IsCompleted);
        bench.Field.Silent.Clear();
        EquipmentControlAudit confirmed = await waiting.WaitAsync(Prompt);
        Assert.Equal(("confirmed", (double?)1), (confirmed.Feedback, confirmed.ObservedValue));
        await using ScadaDbContext database = bench.Database.Open();
        Assert.Equal("confirmed", (await database.Set<EquipmentControlAudit>().SingleAsync(item => item.Id == confirmed.Id)).Feedback);
    }

    [SkippableFact]
    public async Task SlowConnectionDoesNotDelayOtherConnections()
    {
        await using Bench bench = await Bench.CreateAsync();
        TaskCompletionSource<bool> reply = new(TaskCreationOptions.RunContinuationsAsynchronously);
        bench.Field.Replies[bench.Fan] = reply.Task;
        Task<EquipmentControlAudit> slow = bench.SendAsync(bench.Fan, 1);
        await bench.Field.Started.WaitAsync(Prompt);
        Task<EquipmentControlAudit> behind = bench.SendAsync(bench.Damper, 1);

        EquipmentControlAudit pump = await bench.SendAsync(bench.Pump, 1).WaitAsync(Prompt);

        Assert.Equal("confirmed", pump.Feedback);
        // 同一條連線的下一筆仍要等前一筆寫完
        Assert.False(behind.IsCompleted);
        reply.SetResult(false);
        EquipmentControlAudit failed = await slow.WaitAsync(Prompt);
        Assert.Equal(("failed", ControlReasons.WriteFailed), (failed.Outcome, failed.Reason));
        Assert.Equal("confirmed", (await behind.WaitAsync(Prompt)).Feedback);
    }

    [SkippableFact]
    public async Task StopIsWrittenRightAfterAnUnconfirmedStart()
    {
        await using Bench bench = await Bench.CreateAsync();
        bench.Field.Silent.Add(bench.Fan);
        Task<EquipmentControlAudit> start = bench.SendAsync(bench.Fan, 1);
        await bench.Field.Started.WaitAsync(Prompt);
        Task<EquipmentControlAudit> stop = bench.SendAsync(bench.Fan, 0);

        // 啟動已被改寫，不再等待，也不是逾時
        EquipmentControlAudit started = await start.WaitAsync(Prompt);
        Assert.Equal(("written", null, null), (started.Outcome, started.Feedback, started.Reason));
        bench.Field.Silent.Clear();
        EquipmentControlAudit stopped = await stop.WaitAsync(Prompt);

        Assert.Equal("confirmed", stopped.Feedback);
        Assert.Equal([1, 0], bench.Field.Written.Select(item => item.Value));
        await using ScadaDbContext database = bench.Database.Open();
        Assert.Equal(stopped.Id,
            (await database.Set<EquipmentControlAudit>().SingleAsync(item => item.Id == started.Id)).OverriddenById);
    }

    [SkippableFact]
    public async Task FailedWriteDoesNotStopTheNextOnTheSameConnection()
    {
        await using Bench bench = await Bench.CreateAsync();
        bench.Field.Replies[bench.Fan] = Task.FromException<bool>(new UnauthorizedAccessException("COM9"));

        EquipmentControlAudit[] audits = await Task.WhenAll(bench.SendAsync(bench.Fan, 1), bench.SendAsync(bench.Damper, 1))
            .WaitAsync(Prompt);

        Assert.Equal([("failed", ControlReasons.WriteFailed), ("written", null)],
            audits.Select(item => (item.Outcome, item.Reason)));
    }

    [SkippableFact]
    public async Task SimultaneousArmingRecordsWhichOneWasOverridden()
    {
        await using Bench bench = await Bench.CreateAsync();
        await using ScadaDbContext database = bench.Database.Open();
        EquipmentItem fan = new() { Id = Guid.NewGuid(), Name = "Fan", SubsystemId = "ventilation" };
        database.AddRange(fan, new EquipmentPoint { PointId = bench.Fan, EquipmentId = fan.Id },
            new PointAlarm(bench.Fan, true, "on", null, "Fan", 1, true));
        await database.SaveChangesAsync();

        EquipmentControlAudit[] audits = await Task.WhenAll(
            bench.SendAsync(bench.Fan, 0, EquipmentControlKind.Arming), bench.SendAsync(bench.Fan, 1, EquipmentControlKind.Arming))
            .WaitAsync(Prompt);

        Assert.All(audits, audit => Assert.Equal("written", audit.Outcome));
        Assert.Equal([audits[1].Id, null], await database.Set<EquipmentControlAudit>().AsNoTracking()
            .OrderBy(item => item.AcceptedAt).Select(item => item.OverriddenById).ToArrayAsync());
    }

    [SkippableFact]
    public async Task StoppingCancelsCommandsStillWaiting()
    {
        await using Bench bench = await Bench.CreateAsync();
        bench.Field.Silent.Add(bench.Fan);
        Task<EquipmentControlAudit> waiting = bench.SendAsync(bench.Fan, 1);
        await bench.Field.Started.WaitAsync(Prompt);

        await bench.Control.StopAsync(default).WaitAsync(Prompt);

        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => waiting.WaitAsync(Prompt));
    }

    /// <summary>兩台模擬設備：風機與風門在同一台，水泵在另一台。</summary>
    private sealed class Bench(TemporaryDatabase database, ServiceProvider services, EquipmentControlService control,
        ModbusDriver modbus, FieldDevices devices, Guid[] points) : IAsyncDisposable
    {
        public TemporaryDatabase Database => database;
        public EquipmentControlService Control => control;
        public FieldDevices Field => devices;
        public Guid Fan => points[0];
        public Guid Damper => points[1];
        public Guid Pump => points[2];

        public static async Task<Bench> CreateAsync()
        {
            TemporaryDatabase temporary = await TemporaryDatabase.CreateAsync();
            Device air = new(Guid.NewGuid(), "ventilation", "Air", "simulation");
            Device water = new(Guid.NewGuid(), "ventilation", "Water", "simulation");
            Point[] points =
            [
                new(Guid.NewGuid(), air.Id, "Fan", true, false), new(Guid.NewGuid(), air.Id, "Damper", true, false),
                new(Guid.NewGuid(), water.Id, "Pump", true, false)
            ];
            await using (ScadaDbContext setup = temporary.Open())
            {
                setup.AddRange(air, water);
                setup.AddRange(points);
                setup.AddRange(points.Select(point => new PointBinding(point.Id, "sim/" + point.Name)));
                await setup.SaveChangesAsync();
            }

            ServiceCollection collection = new();
            temporary.AddTo(collection);
            collection.AddScoped<RoleAccess>();
            collection.AddScoped<IEquipmentScope, Modules.Equipment.Items.EquipmentAccessScope>();
            collection.AddScoped<ISiteViewingScope, Modules.Site.SiteAccessScope>();
            ServiceProvider provider = collection.BuildServiceProvider();
            IConfiguration configuration = new ConfigurationBuilder().AddInMemoryCollection(points.SelectMany(point =>
                new KeyValuePair<string, string?>[]
                {
                    new($"EquipmentControl:Points:{point.Id}:Writable", "true"),
                    new($"EquipmentControl:Points:{point.Id}:FeedbackTimeoutMs", "10000")
                })).Build();
            FieldDevices field = new();
            ModbusDriver modbus = new();
            EquipmentControlService control = TestControl.Create(provider.GetRequiredService<IServiceScopeFactory>(),
                configuration, new SimulatedPointDriver(), modbus, new TestRunPermit(), writer: field);
            await control.StartAsync(default);
            return new(temporary, provider, control, modbus, field, [.. points.Select(point => point.Id)]);
        }

        public Task<EquipmentControlAudit> SendAsync(Guid point, double value,
            EquipmentControlKind kind = EquipmentControlKind.Control) => control.ExecuteAsync(
            new EquipmentControlRequest(point, value, "測試", EquipmentCommandSource.Schedule, kind), default);

        public async ValueTask DisposeAsync()
        {
            await control.StopAsync(default);
            control.Dispose();
            modbus.Dispose();
            await services.DisposeAsync();
            await database.DisposeAsync();
        }
    }

    /// <summary>代替現場設備：可指定不回饋的點位，或寫入何時、以什麼結果結束。</summary>
    private sealed class FieldDevices : IPointControlWriter
    {
        private readonly ConcurrentDictionary<Guid, double> values = new();
        private readonly TaskCompletionSource started = new(TaskCreationOptions.RunContinuationsAsynchronously);

        public ConcurrentBag<Guid> Silent { get; } = [];
        public ConcurrentDictionary<Guid, Task<bool>> Replies { get; } = new();
        public ConcurrentQueue<(Guid Point, double Value)> Written { get; } = new();
        /// <summary>第一筆命令已開始寫入。</summary>
        public Task Started => started.Task;

        public bool Handles(Prepared item) => true;

        public async Task<bool> WriteAsync(Prepared item, CancellationToken token)
        {
            started.TrySetResult();
            if (Replies.TryGetValue(item.Audit.PointId, out Task<bool>? reply) && !await reply.WaitAsync(token))
            {
                return false;
            }

            Written.Enqueue((item.Audit.PointId, item.Audit.Value));
            values[item.Audit.PointId] = item.Audit.Value;
            return true;
        }

        public Task<double?> ObserveAsync(Prepared item, CancellationToken token) =>
            Task.FromResult(Silent.Contains(item.Audit.PointId) ? null : (double?)values[item.Audit.PointId]);
    }
}

using Scada.Server.Modules.Sampling.Acquisition;
using Scada.Server.Modules.Alarms;
using Scada.Server.Modules.Sampling;
using Scada.Server.Modules.Energy.DemandShedding;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Time.Testing;
using Scada.Server.Database;
using Scada.Server.Modules.Energy;
using Scada.Server.Modules.Equipment;
using Scada.Server.Modules.EquipmentControl;
using Scada.Server.Modules.Points;
using Scada.Server.Tests.Database;
using Scada.Server.Tests.Licensing;

namespace Scada.Server.Tests.Energy;

/// <summary>需要 PostgreSQL：設定 SCADA_SITE_TEST_CONNECTION 時執行。需量依設定的間隔取樣，取樣值來自最近一輪採集。</summary>
public sealed class DemandSamplingPostgresTests
{
    private const string MeterPoints = "scada_meter_points";
    private static readonly DateTimeOffset Start = new(2026, 12, 7, 8, 0, 0, TimeSpan.Zero);

    [SkippableFact]
    public async Task DemandIsSampledAtTheConfiguredInterval()
    {
        await using TemporaryDatabase temporary = await TemporaryDatabase.CreateAsync();
        await using ScadaDbContext database = temporary.Open();
        Guid power = Guid.NewGuid();
        DemandSheddingSettings settings = await SeedAsync(database, power);
        FakeTimeProvider clock = new(Start);
        SamplingProgress progress = new();
        CurrentReadings readings = new();
        StageAlarms alarms = new();
        ServiceCollection services = new();
        temporary.AddTo(services);
        services.AddSingleton<TimeProvider>(clock).AddSingleton<ISamplingProgress>(progress).AddSingleton(readings)
            .AddSingleton<IStageAlarms>(alarms).AddSingleton<ILoadSwitches, NoSwitches>()
            .AddSingleton<IEquipmentControl, NoControl>().AddScoped<DemandSettingsReader>()
            .AddScoped<DemandPowerReader>().AddScoped<DemandSheddingExecution>();
        await using ServiceProvider provider = services.BuildServiceProvider();
        using DemandSheddingWorker worker = new(provider.GetRequiredService<IServiceScopeFactory>(), clock,
            new TestRunPermit(), NullLogger<DemandSheddingWorker>.Instance);

        // 每秒檢查一次，回傳哪幾秒真的取樣
        async Task<int[]> SampledAsync(int seconds)
        {
            List<int> sampled = [];
            for (int second = 1; second <= seconds; second++)
            {
                clock.Advance(TimeSpan.FromSeconds(1));
                progress.Completed(new SamplingRound(clock.GetUtcNow().UtcDateTime, new HashSet<Guid>()));
                readings.Apply([new PointSample(power, clock.GetUtcNow().UtcDateTime, 480, "good")]);
                temporary.ForgetTouchedTables();
                await worker.PollAsync(default);
                if (temporary.TouchedTables.Contains(MeterPoints))
                {
                    sampled.Add(second);
                }
            }

            return [.. sampled];
        }

        // 第 1 秒讀入設定，之後每 5 秒取樣
        int[] sampled = await SampledAsync(12);
        Assert.Equal([2, 7, 12], sampled);
        Assert.Empty(alarms.Raised);
        Assert.Equal(10, (await SampledAsync(50)).Length);
        Assert.Equal([1], alarms.Raised);

        // 改成每秒：儲存後立即套用
        settings.SampleIntervalSec = 1;
        settings.Revision++;
        await database.SaveChangesAsync();
        sampled = await SampledAsync(5);
        Assert.Equal([2, 3, 4, 5], sampled);
    }

    private static async Task<DemandSheddingSettings> SeedAsync(ScadaDbContext database, Guid power)
    {
        Device device = new(Guid.NewGuid(), "lighting", "Fixture", "simulation");
        EquipmentItem meter = new() { Id = Guid.NewGuid(), Name = "總電表", SubsystemId = "energy" };
        database.AddRange(device, new Point(power, device.Id, "kW", true, false), meter,
            new EquipmentPoint { PointId = power, EquipmentId = meter.Id },
            new Meter { EquipmentId = meter.Id, Kind = "electric" },
            new MeterPointItem { PointId = power, EquipmentId = meter.Id, Item = "power" });
        DemandSheddingSettings settings = new()
        {
            Revision = 1,
            Enabled = true,
            StageCount = 2,
            SourceEquipmentId = meter.Id,
            ContractKw = 500,
            ThresholdKw = 450,
            DelaySec = 60,
            RestoreBelowKw = 400,
            RestoreDelaySec = 300
        };
        database.Add(settings);
        database.AddRange(
            new DemandSheddingStage { Stage = 1, EstimatedKw = 30, AlarmLevel = "提示", AlarmText = "第一階段" },
            new DemandSheddingStage { Stage = 2, EstimatedKw = 40, AlarmLevel = "一般", AlarmText = "第二階段" });
        await database.SaveChangesAsync();
        return settings;
    }

    private sealed class StageAlarms : IStageAlarms
    {
        public List<int> Raised { get; } = [];

        public Task RaiseAsync(int stage, string level, string text, CancellationToken token)
        {
            Raised.Add(stage);
            return Task.CompletedTask;
        }

        public Task RecoverAsync(int stage, CancellationToken token) => Task.CompletedTask;
    }

    private sealed class NoSwitches : ILoadSwitches
    {
        public Task<IReadOnlyList<LoadSwitch>> ReadAsync(IReadOnlyList<LoadChoice> loads, CancellationToken token) =>
            Task.FromResult<IReadOnlyList<LoadSwitch>>([]);

        public Task<LoadStopHistory> SinceAsync(Guid pointId, DateTime since, CancellationToken token) =>
            throw new NotSupportedException("沒有設備，不會查詢");
    }

    private sealed class NoControl : IEquipmentControl
    {
        public Task<EquipmentControlAudit> ExecuteAsync(EquipmentControlRequest request, CancellationToken cancellationToken) =>
            throw new NotSupportedException("沒有設備，不會送出控制");

        public Task QueueAsync(EquipmentControlRequest request, CancellationToken cancellationToken) =>
            ExecuteAsync(request, cancellationToken);
    }
}

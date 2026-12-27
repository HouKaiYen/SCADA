using Scada.Server.Modules.DataImport.PointTable;
using System.Collections.Concurrent;
using System.Globalization;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Time.Testing;
using Scada.Server.Database;
using Scada.Server.Modules.EquipmentControl;
using Scada.Server.Modules.EquipmentControl.Schedules;
using Scada.Server.Modules.Points;
using Scada.Server.Tests.Database;
using Scada.Server.Tests.Licensing;

namespace Scada.Server.Tests.EquipmentControl.Schedules;

/// <summary>需要 PostgreSQL：設定 SCADA_SITE_TEST_CONNECTION 時執行。排程每秒檢查，但只在時間到或設定改變時讀取排程。</summary>
public sealed class ScheduleTimingPostgresTests
{
    private static readonly DateTimeOffset Start = new(2026, 12, 7, 8, 0, 0, TimeSpan.FromHours(8));

    [SkippableFact]
    public async Task SchedulesAreOnlyReadWhenDueOrChanged()
    {
        await using TemporaryDatabase temporary = await TemporaryDatabase.CreateAsync();
        Guid point = Guid.NewGuid();
        await using ScadaDbContext database = temporary.Open();
        Device device = new(Guid.NewGuid(), "lighting", "Fixture", "simulation");
        ManagedSchedule schedule = new()
        {
            Id = Guid.NewGuid(),
            Draft = At(point, Start.AddMinutes(2)),
            Published = At(point, Start.AddMinutes(2)),
            Enabled = true,
            EffectiveAt = Start.ToUniversalTime()
        };
        database.AddRange(device, new Point(point, device.Id, "Lamp", true, false), schedule);
        await database.SaveChangesAsync();

        ServiceCollection services = new();
        temporary.AddTo(services);
        await using ServiceProvider provider = services.BuildServiceProvider();
        FakeTimeProvider clock = new(Start);
        Control control = new();
        using EquipmentScheduleWorker worker = new(provider.GetRequiredService<IServiceScopeFactory>(),
            new ConfigurationBuilder().AddInMemoryCollection([new($"EquipmentControl:Points:{point}:Writable", "true")]).Build(),
            control, null!, clock, new TestRunPermit(), NullLogger<EquipmentScheduleWorker>.Instance);
        async Task PassAsync(int seconds)
        {
            clock.Advance(TimeSpan.FromSeconds(seconds));
            await worker.PollAsync(Start, default);
        }

        await PassAsync(0);
        temporary.ForgetTouchedTables();
        await PassAsync(1);
        Assert.Equal(["scada_settings_changes"], temporary.TouchedTables);

        // 改成更早的時間：不必等原本的時間
        schedule.Published = At(point, Start.AddMinutes(1));
        await database.SaveChangesAsync();
        await PassAsync(1);
        await PassAsync(57);
        Assert.Empty(control.Requests);
        await PassAsync(1);
        Assert.Single(control.Requests);

        await PassAsync(1);
        Assert.Single(control.Requests);
    }

    [SkippableFact]
    public async Task NumberOfQueriesDoesNotGrowWithSchedulesOrTargets()
    {
        await using TemporaryDatabase temporary = await TemporaryDatabase.CreateAsync();
        await using ScadaDbContext database = temporary.Open();
        Device device = new(Guid.NewGuid(), "lighting", "Fixture", "simulation");
        database.Add(device);

        async Task<int> CommandsAsync(int schedules, int targets)
        {
            for (int schedule = 0; schedule < schedules; schedule++)
            {
                Point[] points = [.. Enumerable.Range(0, targets).Select(index =>
                    new Point(Guid.NewGuid(), device.Id, $"Lamp {index}", true, false))];
                database.AddRange(points);
                string definition = At([.. points.Select(point => point.Id)], Start.AddHours(1));
                database.Add(new ManagedSchedule
                {
                    Id = Guid.NewGuid(),
                    Draft = definition,
                    Published = definition,
                    Enabled = true,
                    EffectiveAt = Start.ToUniversalTime()
                });
            }

            await database.SaveChangesAsync();
            ServiceCollection services = new();
            temporary.AddTo(services);
            await using ServiceProvider provider = services.BuildServiceProvider();
            using EquipmentScheduleWorker worker = new(provider.GetRequiredService<IServiceScopeFactory>(),
                new ConfigurationBuilder().Build(), new Control(), null!, new FakeTimeProvider(Start), new TestRunPermit(),
                NullLogger<EquipmentScheduleWorker>.Instance);
            temporary.ForgetTouchedTables();
            await worker.PollAsync(Start, default);
            Assert.Contains("scada_equipment_schedule_runs", temporary.TouchedTables);
            return temporary.Commands;
        }

        int single = await CommandsAsync(1, 1);
        Assert.Equal(single, await CommandsAsync(4, 10));
    }

    private static string At(Guid point, DateTimeOffset due) => At([point], due);

    private static string At(Guid[] points, DateTimeOffset due) => JsonSerializer.Serialize(new ScheduleService.Definition(
        [.. points.Select(point => new ScheduleService.Target(point, Kind: "control"))], Name: "公共區照明", Mode: "once", Date: DateOnly.FromDateTime(due.DateTime),
        Entries: [new(due.ToString("HH:mm", CultureInfo.InvariantCulture), [.. points.Select((_, index) => new ScheduleService.EntryAction(index, "set", 1))])]), ScheduleDefinitions.Json);

    private sealed class Control : IEquipmentControl
    {
        public ConcurrentQueue<EquipmentControlRequest> Requests { get; } = new();

        public Task<EquipmentControlAudit> ExecuteAsync(EquipmentControlRequest request, CancellationToken cancellationToken)
        {
            Requests.Enqueue(request);
            return Task.FromResult(new EquipmentControlAudit(Guid.NewGuid(), request.PointId, request.Actor, "Schedule",
                request.Value, DateTimeOffset.UtcNow));
        }

        public Task QueueAsync(EquipmentControlRequest request, CancellationToken cancellationToken) =>
            ExecuteAsync(request, cancellationToken);
    }
}

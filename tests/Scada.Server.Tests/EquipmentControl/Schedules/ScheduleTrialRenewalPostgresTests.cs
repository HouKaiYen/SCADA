using System.Collections.Concurrent;
using System.Globalization;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Scada.Server.Database;
using Scada.Server.Modules.EquipmentControl;
using Scada.Server.Modules.EquipmentControl.Schedules;
using Scada.Server.Modules.Points;
using Scada.Server.Tests.Licensing;

namespace Scada.Server.Tests.EquipmentControl.Schedules;

// 規格 trial-renewal「停止期間錯過排程」：再次啟用後不補執行，留下紀錄，之後的排程照常執行。
public sealed class ScheduleTrialRenewalPostgresTests
{
    private sealed class Clock(DateTimeOffset now) : TimeProvider
    {
        public DateTimeOffset Now { get; set; } = now;
        public override DateTimeOffset GetUtcNow() => Now;
    }

    private sealed class Control : IEquipmentControl
    {
        public ConcurrentQueue<EquipmentControlRequest> Requests { get; } = new();

        public Task<EquipmentControlAudit> ExecuteAsync(EquipmentControlRequest request, CancellationToken cancellationToken)
        {
            Requests.Enqueue(request);
            return Task.FromResult<EquipmentControlAudit>(new(Guid.NewGuid(), request.PointId, request.Actor, "Schedule",
                request.Value, DateTimeOffset.UtcNow));
        }

        public Task QueueAsync(EquipmentControlRequest request, CancellationToken cancellationToken) =>
            ExecuteAsync(request, cancellationToken);
    }

    [SkippableFact]
    public async Task SchedulesMissedWhileTheTrialEndedAreRecordedButNotExecuted()
    {
        await using TestSchema schema = await TestSchema.CreateAsync();
        using CancellationTokenSource timeout = new(TimeSpan.FromSeconds(60));
        CancellationToken token = timeout.Token;
        // 案場時區固定 UTC+8：07:30 試用已結束，08:00 與 08:20 有開燈排程
        DateTimeOffset start = new(2026, 12, 7, 7, 30, 0, TimeSpan.FromHours(8));
        Guid point = Guid.NewGuid();
        IConfiguration configuration = new ConfigurationBuilder().AddInMemoryCollection(
            new Dictionary<string, string?> { [$"EquipmentControl:Points:{point}:Writable"] = "true" }).Build();
        ServiceCollection services = new();
        services.AddDbContext<ScadaDbContext>(options => options.UseNpgsql(schema.Connection));
        await using ServiceProvider provider = services.BuildServiceProvider();
        await using ScadaDbContext database = schema.Open();
        Device device = new(Guid.NewGuid(), "ventilation", "Fixture", "simulation");
        database.Add(device);
        database.Add(new Point(point, device.Id, "P0", true, false));
        string definition = JsonSerializer.Serialize(new ScheduleService.Definition(
            [new(point, Kind: "control")], Name: "公共區照明", Mode: "once", Date: DateOnly.FromDateTime(start.DateTime),
            Entries: [new("08:00", [new(0, "set", 1)]), new("08:20", [new(0, "set", 1)])]), ScheduleDefinitions.Json);
        database.Add(new ManagedSchedule
        {
            Id = Guid.NewGuid(),
            Revision = 1,
            Draft = definition,
            Published = definition,
            Enabled = true,
            EffectiveAt = start.ToUniversalTime()
        });
        await database.SaveChangesAsync(token);

        Clock clock = new(start);
        Control control = new();
        TestRunPermit permit = new() { Allowed = false };
        using EquipmentScheduleWorker worker = new(provider.GetRequiredService<IServiceScopeFactory>(), configuration,
            control, null!, clock, permit, NullLogger<EquipmentScheduleWorker>.Instance);
        await worker.StartAsync(token);

        async Task<List<string>> OutcomesAsync() => await database.Database.SqlQueryRaw<string>("""
            SELECT outcome AS "Value" FROM scada_equipment_schedule_runs ORDER BY scheduled_at
            """).ToListAsync(token);
        async Task UntilRunsAsync(int count)
        {
            while ((await OutcomesAsync()).Count < count)
            {
                await Task.Delay(200, token);
            }
        }

        clock.Now = start.AddMinutes(40);
        await Task.Delay(2500, token);
        Assert.Empty(await OutcomesAsync());
        permit.Allowed = true;
        await UntilRunsAsync(1);
        Assert.Equal("missed", Assert.Single(await OutcomesAsync()));
        Assert.Empty(control.Requests);

        clock.Now = start.AddMinutes(50);
        await UntilRunsAsync(2);
        while (control.Requests.IsEmpty)
        {
            await Task.Delay(200, token);
        }
        Assert.Single(control.Requests);
        await worker.StopAsync(token);
    }
}

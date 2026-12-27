using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Scada.Server.Database;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Communication;
using Scada.Server.Modules.Communication.Bacnet;
using Scada.Server.Modules.Communication.Modbus;
using Scada.Server.Modules.Equipment.Items;
using Scada.Server.Modules.EquipmentControl;
using Scada.Server.Modules.Points;
using Scada.Server.Modules.Site;
using Scada.Server.Tests.Database;
using Scada.Server.Tests.Licensing;

namespace Scada.Server.Tests.EquipmentControl;

/// <summary>需要 PostgreSQL：設定 SCADA_SITE_TEST_CONNECTION 時執行。模擬點位受理時的檢查與紀錄內容。</summary>
public sealed class SimulatedControlPostgresTests
{
    [SkippableFact]
    public async Task SimulatedPointIsCheckedBeforeWriting()
    {
        await using TemporaryDatabase temporary = await TemporaryDatabase.CreateAsync();
        Device device = new(Guid.NewGuid(), "lighting", "Fixture", "simulation");
        Device other = new(Guid.NewGuid(), "lighting", "Other", "simulation");
        Point writable = new(Guid.NewGuid(), device.Id, "Lamp", true, false);
        Point locked = new(Guid.NewGuid(), device.Id, "Locked", true, false);
        Point silent = new(Guid.NewGuid(), device.Id, "Silent", true, false);
        Point foreign = new(Guid.NewGuid(), device.Id, "Foreign", true, false);
        Point feedback = new(Guid.NewGuid(), device.Id, "Feedback", true, false);
        Point elsewhere = new(Guid.NewGuid(), other.Id, "Elsewhere", true, false);
        await using (ScadaDbContext database = temporary.Open())
        {
            database.AddRange(device, other, writable, locked, silent, foreign, feedback, elsewhere);
            database.AddRange(new[] { writable, locked, silent, foreign, feedback, elsewhere }
                .Select(point => new PointBinding(point.Id, $"sim/{point.Name}")));
            database.Accounts.Add(new Account
            {
                Username = "engineer",
                PasswordHash = "fixture",
                Role = AccountsModule.Engineer
            });
            await database.SaveChangesAsync();
        }

        ServiceCollection services = new();
        temporary.AddTo(services);
        services.AddScoped<RoleAccess>();
        services.AddScoped<IEquipmentScope, EquipmentAccessScope>();
        services.AddScoped<ISiteViewingScope, SiteAccessScope>();
        await using ServiceProvider provider = services.BuildServiceProvider();
        IConfiguration configuration = new ConfigurationBuilder().AddInMemoryCollection(
        [
            new($"EquipmentControl:Points:{writable.Id}:Writable", "true"),
            new($"EquipmentControl:Points:{silent.Id}:Writable", "true"),
            new($"EquipmentControl:Points:{silent.Id}:FeedbackPointId", feedback.Id.ToString()),
            new($"EquipmentControl:Points:{silent.Id}:FeedbackTimeoutMs", "50"),
            new($"EquipmentControl:Points:{foreign.Id}:Writable", "true"),
            new($"EquipmentControl:Points:{foreign.Id}:FeedbackPointId", elsewhere.Id.ToString())
        ]).Build();
        using ModbusDriver modbus = new();
        TestRunPermit permit = new();
        using EquipmentControlService control = new(provider.GetRequiredService<IServiceScopeFactory>(), configuration,
            new SimulatedPointDriver(), modbus, new BacnetDriver(TimeProvider.System), TimeProvider.System, permit,
            NullLogger<EquipmentControlService>.Instance);
        await control.StartAsync(default);

        Task<EquipmentControlAudit> Send(Point point, double value = 1, string actor = "ghost",
            EquipmentCommandSource source = EquipmentCommandSource.Schedule,
            EquipmentControlKind kind = EquipmentControlKind.Control) =>
            control.ExecuteAsync(new EquipmentControlRequest(point.Id, value, actor, source, Kind: kind,
                SourceName: "夜間排程"), default);

        EquipmentControlAudit written = await Send(writable);
        Assert.Equal(("written", "confirmed", (double?)1, "control", "夜間排程"),
            (written.Outcome, written.Feedback, written.ObservedValue, written.TargetKind, written.SourceName));

        EquipmentControlAudit manual = await Send(writable, actor: "engineer", source: EquipmentCommandSource.Manual);
        Assert.Equal(("written", "engineer"), (manual.Outcome, manual.SourceName));

        EquipmentControlAudit timedOut = await Send(silent);
        Assert.Equal(("written", "timedOut", ControlReasons.TimedOut),
            (timedOut.Outcome, timedOut.Feedback, timedOut.Reason));

        await AssertRejected(Send(locked), ControlReasons.InvalidTarget);
        await AssertRejected(Send(writable, double.NaN), ControlReasons.InvalidTarget);
        await AssertRejected(Send(writable, source: (EquipmentCommandSource)99), ControlReasons.InvalidTarget);
        await AssertRejected(Send(foreign), ControlReasons.InvalidTarget);
        await AssertRejected(Send(writable, source: EquipmentCommandSource.Manual), ControlReasons.Forbidden);
        // 權限先於回饋位址檢查
        await AssertRejected(Send(foreign, source: EquipmentCommandSource.Manual), ControlReasons.Forbidden);
        await AssertRejected(Send(writable, kind: EquipmentControlKind.Release), ControlReasons.NotReleasable);

        permit.Allowed = false;
        await AssertRejected(Send(writable), ControlReasons.TrialEnded);

        await control.StopAsync(default);
    }

    private static async Task AssertRejected(Task<EquipmentControlAudit> command, string reason)
    {
        EquipmentControlAudit audit = await command;
        Assert.Equal(("rejected", reason), (audit.Outcome, audit.Reason));
        Assert.Null(audit.ExecutedAt);
    }
}

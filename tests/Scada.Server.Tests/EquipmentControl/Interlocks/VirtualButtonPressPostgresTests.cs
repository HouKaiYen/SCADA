using Scada.Server.Modules.Sampling.Acquisition;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Scada.Server.Database;
using Scada.Server.Modules.Alarms;
using Scada.Server.Modules.EquipmentControl;
using Scada.Server.Modules.EquipmentControl.Interlocks;
using Scada.Server.Modules.EquipmentControl.Interlocks.Rules;
using Scada.Server.Modules.EquipmentControl.VirtualButtons;
using Scada.Server.Modules.Points;
using Scada.Server.Modules.Sampling;
using Scada.Server.Modules.Site;
using Scada.Server.Tests.Database;
using Scada.Server.Tests.Licensing;

namespace Scada.Server.Tests.EquipmentControl.Interlocks;

/// <summary>需要 PostgreSQL：設定 SCADA_SITE_TEST_CONNECTION 時執行。按下虛擬按鍵的開關狀態、紀錄與觸發的連動。</summary>
public sealed class VirtualButtonPressPostgresTests
{
    private sealed class SaveCounter : SaveChangesInterceptor
    {
        public int Saves { get; private set; }

        public override ValueTask<InterceptionResult<int>> SavingChangesAsync(DbContextEventData eventData,
            InterceptionResult<int> result, CancellationToken cancellationToken = default)
        {
            Saves++;
            return ValueTask.FromResult(result);
        }
    }

    [SkippableFact]
    public async Task PressSwitchesStateAndJudgesRulesUsingTheButton()
    {
        await using TemporaryDatabase temporary = await TemporaryDatabase.CreateAsync();
        Device device = new(Guid.NewGuid(), "lighting", "Fixture", "simulation");
        Point output = new(Guid.NewGuid(), device.Id, "Lamp", true, false);
        VirtualButton toggle = Button(VirtualButtonKinds.Switch, "夜間模式");
        VirtualButton push = Button(VirtualButtonKinds.Button, "全開");
        VirtualButton unused = Button(VirtualButtonKinds.Switch, "未使用");
        await using ScadaDbContext database = temporary.Open();
        if (!await database.Set<SiteSubsystem>().AnyAsync(item => item.Id == "lighting"))
        {
            database.Add(new SiteSubsystem("lighting", true));
        }
        database.AddRange(device, output, toggle, push, unused);
        database.AddRange(Rule("開關連動", toggle.Id, output.Id), Rule("按鈕連動", push.Id, output.Id));
        await database.SaveChangesAsync();

        SaveCounter counter = new();
        ServiceCollection services = new();
        temporary.AddTo(services);
        services.ConfigureDbContext<ScadaDbContext>(options => options.AddInterceptors(counter));
        services.AddScoped<IAutomationAlarms, NoAutomationAlarms>();
        await using ServiceProvider provider = services.BuildServiceProvider();
        using EquipmentInterlockWorker worker = new(provider.GetRequiredService<IServiceScopeFactory>(), null!,
            new ConfigurationBuilder().Build(), TimeProvider.System, new TestRunPermit(), new SamplingProgress(),
            new CurrentReadings(), NullLogger<EquipmentInterlockWorker>.Instance);
        ActivationOrigin origin = new(EquipmentCommandSource.Manual, User: "operator");

        async Task<(ActivationPlan Plan, int Saves)> PressAsync(Guid button, double? value = null)
        {
            int before = counter.Saves;
            ActivationPlan plan = await worker.PressAsync(button, value, origin, default);
            return (plan, counter.Saves - before);
        }
        Task<bool?> StateAsync(Guid button) => database.Set<VirtualButtonState>().AsNoTracking()
            .Where(state => state.ButtonId == button).Select(state => (bool?)state.On).SingleOrDefaultAsync();
        Task<EquipmentControlAudit> RecordAsync(ActivationPlan plan) =>
            database.Set<EquipmentControlAudit>().AsNoTracking().SingleAsync(audit => audit.Id == plan.RecordId);

        // 沒有連動使用的開關：狀態與紀錄同一次存檔
        (ActivationPlan idle, int idleSaves) = await PressAsync(unused.Id);
        Assert.Equal((1, "noRules", 1), (idle.Value, idle.Outcome, idleSaves));
        Assert.True(await StateAsync(unused.Id));
        EquipmentControlAudit record = await RecordAsync(idle);
        Assert.Equal(("skipped", ControlReasons.NoRules, 1d), (record.Outcome, record.Reason, record.Value));
        Assert.Equal(0, (await PressAsync(unused.Id)).Plan.Value);
        Assert.False(await StateAsync(unused.Id));

        (ActivationPlan on, _) = await PressAsync(toggle.Id);
        Assert.Equal(("executed", "開關連動"), (on.Outcome, Assert.Single(on.Rules)));
        Assert.Equal((output.Id, 1d), (Assert.Single(on.Commands).PointId, on.Commands[0].Value));
        Assert.True(await StateAsync(toggle.Id));
        ActivationPlan off = (await PressAsync(toggle.Id)).Plan;
        Assert.Equal(0d, Assert.Single(off.Commands).Value);
        Assert.False(await StateAsync(toggle.Id));

        // 按鈕每次按下都只送出「成立時」，沒有保存狀態
        Assert.Equal(1d, Assert.Single((await PressAsync(push.Id)).Plan.Commands).Value);
        Assert.Equal(1d, Assert.Single((await PressAsync(push.Id)).Plan.Commands).Value);
        Assert.Null(await StateAsync(push.Id));
        (ActivationPlan released, int releasedSaves) = await PressAsync(push.Id, 0);
        Assert.Equal((null, 0), (released.RecordId, releasedSaves));

        // 暫停時只記錄，開關狀態不變
        AutomationSetting? setting = await database.Set<AutomationSetting>().SingleOrDefaultAsync();
        if (setting is null)
        {
            database.Add(setting = new AutomationSetting());
        }
        setting.Paused = true;
        await database.SaveChangesAsync();
        ActivationPlan paused = (await PressAsync(toggle.Id)).Plan;
        Assert.Equal("paused", paused.Outcome);
        Assert.Empty(paused.Commands);
        Assert.False(await StateAsync(toggle.Id));
        Assert.Equal(ControlReasons.Paused, (await RecordAsync(paused)).Reason);
    }

    private static VirtualButton Button(string kind, string name) => new()
    {
        Id = Guid.NewGuid(),
        Name = name,
        Kind = kind,
        SubsystemId = "lighting",
        Scope = VirtualButtonKinds.SubsystemScope
    };

    private static EquipmentInterlockRule Rule(string name, Guid button, Guid output) => new()
    {
        Id = Guid.NewGuid(),
        Name = name,
        Enabled = true,
        DefinitionJson = RuleDefinition.Write(new RuleGraph(
            [
                new("p", new PointNode(VirtualTargets.Button(button)), 0, 0),
                new("on", new CompareNode("gt", 0), 0, 0),
                new("a", new ActionNode(output.ToString(), false, 1, 0), 0, 0)
            ],
            [new("p", "on"), new("on", "a")]))
    };
}

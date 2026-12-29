using System.Collections.Concurrent;
using Scada.Server.Modules.Sampling.Acquisition;
using Scada.Server.Modules.Alarms;
using Scada.Server.Modules.Sampling;
using Scada.Server.Modules.EquipmentControl.Interlocks.Rules;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Scada.Server.Database;
using Scada.Server.Modules.EquipmentControl;
using Scada.Server.Modules.EquipmentControl.Interlocks;
using Scada.Server.Modules.Points;
using Scada.Server.Tests.Database;
using Scada.Server.Tests.Licensing;

namespace Scada.Server.Tests.EquipmentControl.Interlocks;

/// <summary>需要 PostgreSQL：設定 SCADA_SITE_TEST_CONNECTION 時執行。時鐘由測試推進，區分「讀值改變」與「時間到達」。</summary>
public sealed class InterlockTimingPostgresTests
{
    [SkippableFact]
    public async Task ChangedReadingIsJudgedWithoutWaitingForTheNextCheck()
    {
        await using Site site = await Site.CreateAsync(new CompareNode("eq", 1));
        await site.RoundAsync(0);

        await site.RoundAsync(1);

        Assert.Equal(1, await site.FiredAsync());
    }

    [SkippableFact]
    public async Task UnchangedInputsOnlyCheckWhetherSettingsChanged()
    {
        await using Site site = await Site.CreateAsync(new CompareNode("eq", 1));
        await site.RoundAsync(0);
        await site.RoundAsync(0);
        site.Database.ForgetTouchedTables();

        await site.RoundAsync(0);
        await site.PassAsync(TimeSpan.FromSeconds(1));

        Assert.Equal(["scada_settings_changes"], site.Database.TouchedTables);
    }

    [SkippableFact]
    public async Task SustainedConditionFiresWhenTheTimeArrives()
    {
        await using Site site = await Site.CreateAsync(new CompareNode("eq", 1), new SustainNode(5));
        await site.RoundAsync(0);
        await site.RoundAsync(1);

        await site.PassAsync(TimeSpan.FromSeconds(3));
        Assert.Equal(0, await site.FiredAsync());

        await site.PassAsync(TimeSpan.FromSeconds(3));
        Assert.Equal(1, await site.FiredAsync());
    }

    [SkippableFact]
    public async Task DisabledRuleStopsWithoutARestart()
    {
        await using Site site = await Site.CreateAsync(new CompareNode("eq", 1));
        await site.RoundAsync(0);

        await using ScadaDbContext database = site.Database.Open();
        await database.Set<EquipmentInterlockRule>().ExecuteUpdateAsync(setters => setters
            .SetProperty(rule => rule.Enabled, false).SetProperty(rule => rule.RunVersion, rule => rule.RunVersion + 1));
        await site.RoundAsync(1);

        Assert.Equal(0, await site.FiredAsync());
    }

    [SkippableFact]
    public async Task ReadingMissedWhileTheDatabaseWasDownIsJudgedLater()
    {
        await using Site site = await Site.CreateAsync(new CompareNode("eq", 1));
        await site.RoundAsync(0);

        site.Database.Unavailable = true;
        await site.RoundAsync(1);
        site.Database.Unavailable = false;
        await site.PassAsync(TimeSpan.FromSeconds(1));

        Assert.Equal(1, await site.FiredAsync());
    }

    [SkippableFact]
    public async Task PausedRuleAlarmStaysWhenSettingsChangeInTheSamePass()
    {
        await using Site site = await Site.CreateAsync(new CompareNode("eq", 1));
        await site.RoundAsync(0);
        for (int change = 1; change <= 10; change++)
        {
            await site.RoundAsync(change % 2);
        }

        Assert.Empty(site.Alarms.Active);
        await using (ScadaDbContext database = site.Database.Open())
        {
            await database.Set<EquipmentInterlockRule>()
                .ExecuteUpdateAsync(setters => setters.SetProperty(rule => rule.Name, "Renamed"));
        }

        await site.RoundAsync(1);
        Assert.Equal(["連動規則暫停：Renamed"], site.Alarms.Active.Values);
        await site.PassAsync(TimeSpan.FromSeconds(31));
        Assert.Single(site.Alarms.Active);
    }

    [SkippableFact]
    public async Task DeviceWithoutFeedbackDoesNotStopJudging()
    {
        await using Site site = await Site.CreateAsync(new CompareNode("eq", 1),
            new ActionNode(Site.Output.ToString(), false, 1, 0));
        await site.RoundAsync(0);
        await site.RoundAsync(1);
        await site.RoundAsync(0);

        Assert.Equal([1, 0], site.Control.Queued.Select(request => request.Value));
    }

    private sealed class Site(TemporaryDatabase database, ServiceProvider services, Guid point) : IAsyncDisposable
    {
        private readonly WorkerClock clock = new();
        private readonly SamplingProgress progress = new();
        private readonly CurrentReadings readings = new();
        /// <summary>可作為控制對象的點位。</summary>
        public static readonly Guid Output = Guid.NewGuid();
        private EquipmentInterlockWorker? worker;

        public TemporaryDatabase Database => database;
        public SilentControl Control { get; } = new();

        public ActiveAutomationAlarms Alarms { get; } = services.GetRequiredService<ActiveAutomationAlarms>();

        /// <summary>建立一條「點位 → 各條件 → 寫入操作紀錄」的規則並啟動連動服務；最後指定控制動作時改為控制設備。</summary>
        public static async Task<Site> CreateAsync(params RuleNodeConfig[] conditions)
        {
            TemporaryDatabase temporary = await TemporaryDatabase.CreateAsync();
            Guid device = Guid.NewGuid(), point = Guid.NewGuid();
            RuleNodeConfig[] chain = [new PointNode(point.ToString()), .. conditions,
                .. conditions[^1] is ActionNode ? Array.Empty<RuleNodeConfig>() : [new NotifyNode(null, "fired")]];
            RuleGraph graph = new([.. chain.Select((config, index) => new RuleNode($"n{index}", config, 0, 0))],
                [.. chain.Skip(1).Select((_, index) => new RuleEdge($"n{index}", $"n{index + 1}"))]);
            await using (ScadaDbContext setup = temporary.Open())
            {
                setup.Add(new Device(device, "ventilation", "Fixture", "simulation"));
                setup.Add(new Point(point, device, "Input", true, false));
                setup.Add(new Point(Output, device, "Output", true, false));
                setup.Add(new EquipmentInterlockRule
                {
                    Id = Guid.NewGuid(),
                    Name = "Fixture",
                    Enabled = true,
                    RunVersion = 1,
                    DefinitionJson = RuleDefinition.Write(graph)
                });
                await setup.SaveChangesAsync();
            }

            ServiceCollection collection = new();
            temporary.AddTo(collection);
            collection.AddSingleton<ActiveAutomationAlarms>();
            collection.AddSingleton<IAutomationAlarms>(provider => provider.GetRequiredService<ActiveAutomationAlarms>());
            Site site = new(temporary, collection.BuildServiceProvider(), point);
            site.worker = new EquipmentInterlockWorker(site.Scopes, site.Control, new ConfigurationBuilder().Build(), site.clock,
                new TestRunPermit(), site.progress, site.readings, NullLogger<EquipmentInterlockWorker>.Instance);
            await site.clock.WakeAsync(() => site.worker.StartAsync(default));
            return site;
        }

        private IServiceScopeFactory Scopes => services.GetRequiredService<IServiceScopeFactory>();

        /// <summary>完成一輪採集；時間幾乎不前進。</summary>
        public Task RoundAsync(double value) => clock.WakeAsync(() =>
        {
            DateTime now = clock.GetUtcNow().UtcDateTime;
            readings.Apply([new PointSample(point, now, value, "good")]);
            progress.Completed(new SamplingRound(now, new HashSet<Guid>()));
        });

        /// <summary>讀值不變，只讓時間經過。</summary>
        public Task PassAsync(TimeSpan time) => clock.WakeAsync(() => clock.Advance(time));

        /// <summary>規則執行動作的次數。</summary>
        public async Task<int> FiredAsync()
        {
            await using ScadaDbContext open = database.Open();
            return await open.Set<EquipmentControlAudit>().CountAsync(audit => audit.Outcome == "written");
        }

        public async ValueTask DisposeAsync()
        {
            await worker!.StopAsync(default);
            worker.Dispose();
            await services.DisposeAsync();
            await database.DisposeAsync();
        }
    }

    /// <summary>設備始終沒有回饋：等待結果的呼叫不會結束。</summary>
    private sealed class SilentControl : IEquipmentControl
    {
        public ConcurrentQueue<EquipmentControlRequest> Queued { get; } = new();

        public async Task<EquipmentControlAudit> ExecuteAsync(EquipmentControlRequest request, CancellationToken cancellationToken)
        {
            await QueueAsync(request, cancellationToken);
            await Task.Delay(Timeout.Infinite, cancellationToken);
            throw new InvalidOperationException();
        }

        public Task QueueAsync(EquipmentControlRequest request, CancellationToken cancellationToken)
        {
            Queued.Enqueue(request);
            return Task.CompletedTask;
        }
    }
}

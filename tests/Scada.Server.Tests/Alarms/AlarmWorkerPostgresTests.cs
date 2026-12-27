using Scada.Server.Modules.Acquisition.Sampling;
using Scada.Server.Modules.Alarms.Detection;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Scada.Server.Database;
using Scada.Server.Modules.Acquisition;
using Scada.Server.Modules.Alarms;
using Scada.Server.Modules.Points;
using Scada.Server.Modules.Realtime;
using Scada.Server.Tests.Database;

namespace Scada.Server.Tests.Alarms;

/// <summary>需要 PostgreSQL：設定 SCADA_SITE_TEST_CONNECTION 時執行。時鐘停住不動，警報只能由採集通知產生。</summary>
public sealed class AlarmWorkerPostgresTests
{
    [SkippableFact]
    public async Task AlarmsFollowEachRoundWithoutWaitingForAPeriod()
    {
        await using Site site = await Site.CreateAsync();

        await site.RoundAsync(0);
        await site.RoundAsync(1);
        Assert.Equal(1, await site.ActiveAsync());

        await site.RoundAsync(0);
        Assert.Equal(0, await site.ActiveAsync());
    }

    [SkippableFact]
    public async Task UnchangedRoundsOnlyCheckWhetherSettingsChanged()
    {
        await using Site site = await Site.CreateAsync();
        await site.RoundAsync(0);
        await site.RoundAsync(1);
        Assert.Equal(1, await site.ActiveAsync());
        site.Database.ForgetTouchedTables();

        for (int round = 0; round < 5; round++)
        {
            await site.RoundAsync(1);
        }

        Assert.Equal(["scada_settings_changes"], site.Database.TouchedTables);
    }

    [SkippableFact]
    public async Task ChangedConditionAppliesOnlyAfterARoundWithTheNewSettings()
    {
        await using Site site = await Site.CreateAsync();
        await site.RoundAsync(0);
        await site.RoundAsync(0);

        await using ScadaDbContext database = site.Database.Open();
        await database.Set<AlarmSource>().ExecuteUpdateAsync(setters => setters
            .SetProperty(source => source.ActiveValue, 0).SetProperty(source => source.ChangedAt, DateTime.UtcNow));
        await site.RoundAsync(0);
        Assert.Equal(0, await site.ActiveAsync());

        await site.RoundAsync(0);
        Assert.Equal(1, await site.ActiveAsync());
    }

    [SkippableFact]
    public async Task AlarmMissedWhileTheDatabaseWasDownIsRaisedLater()
    {
        await using Site site = await Site.CreateAsync();
        await site.RoundAsync(0);
        await site.RoundAsync(0);

        site.Database.Unavailable = true;
        await site.RoundAsync(1);
        Assert.Equal(0, await site.ActiveAsync());

        site.Database.Unavailable = false;
        await site.RoundAsync(1);
        Assert.Equal(1, await site.ActiveAsync());
    }

    [SkippableFact]
    public async Task StoppedSamplingDoesNotChangeAlarms()
    {
        await using Site site = await Site.CreateAsync();
        await site.RoundAsync(0);
        await site.RoundAsync(1);
        Assert.Equal(1, await site.ActiveAsync());

        // 停止採集時讀值改為停用；定期檢查也不得把它當成通訊中斷
        await site.Clock.WakeAsync(() =>
        {
            site.Progress.Stopped();
            site.Readings.Apply([site.Sample(null, "disabled")]);
        });
        await site.Clock.WakeAsync(() => site.Clock.Advance(TimeSpan.FromSeconds(31)));

        await using ScadaDbContext database = site.Database.Open();
        AlarmEvent alarm = await database.Set<AlarmEvent>().SingleAsync();
        Assert.Null(alarm.RecoveredAt);
        Assert.False(alarm.Incomplete);
    }

    private sealed class Site(TemporaryDatabase database, ServiceProvider services, Guid point) : IAsyncDisposable
    {
        private AlarmWorker? worker;

        public TemporaryDatabase Database => database;
        public WorkerClock Clock { get; } = new();
        public SamplingProgress Progress { get; } = new();
        public CurrentReadings Readings { get; } = new();

        public static async Task<Site> CreateAsync()
        {
            TemporaryDatabase temporary = await TemporaryDatabase.CreateAsync();
            Guid device = Guid.NewGuid(), point = Guid.NewGuid(), rule = Guid.NewGuid();
            await using (ScadaDbContext database = temporary.Open())
            {
                database.Add(new Device(device, "ventilation", "Fixture", "simulation"));
                database.Add(new Point(point, device, "Trip", true, false));
                await database.SaveChangesAsync();
                await database.Database.ExecuteSqlAsync($"""
                    INSERT INTO scada_alarm_rules (id, name, category, priority, page_path) VALUES ({rule}, 'Trip', 'Fixture', 1, '/');
                    INSERT INTO scada_alarm_sources (rule_id, point_id, active_value) VALUES ({rule}, {point}, 1);
                    """);
            }

            ServiceCollection services = new();
            temporary.AddTo(services);
            Site site = new(temporary, services.BuildServiceProvider(), point);
            site.worker = new AlarmWorker(site.Services, site.Clock, new NoRealtimeUpdates(), site.Progress, site.Readings,
                NullLogger<AlarmWorker>.Instance);
            await site.Clock.WakeAsync(() => site.worker.StartAsync(default));
            return site;
        }

        private IServiceScopeFactory Services => services.GetRequiredService<IServiceScopeFactory>();

        /// <summary>完成一輪採集，並等警報服務處理完。</summary>
        public async Task RoundAsync(double value)
        {
            Clock.Advance(TimeSpan.FromMilliseconds(10));
            DateTime startedAt = Clock.GetUtcNow().UtcDateTime;
            Clock.Advance(TimeSpan.FromMilliseconds(10));
            Readings.Apply([Sample(value, "good")]);
            await Clock.WakeAsync(() => Progress.Completed(new SamplingRound(startedAt, new HashSet<Guid>())));
        }

        public PointSample Sample(double? value, string quality) => new(point, Clock.GetUtcNow().UtcDateTime, value, quality);

        public async Task<int> ActiveAsync()
        {
            await using ScadaDbContext open = database.Open();
            return await open.Set<AlarmEvent>().CountAsync(alarm => alarm.RecoveredAt == null);
        }

        public async ValueTask DisposeAsync()
        {
            await worker!.StopAsync(default);
            worker.Dispose();
            await services.DisposeAsync();
            await database.DisposeAsync();
        }
    }
}

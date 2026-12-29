using Scada.Server.Modules.Sampling.Acquisition;
using Scada.Server.Modules.Alarms;
using Scada.Server.Modules.Communication.Modbus;
using Scada.Server.Modules.Communication.Bacnet;
using Scada.Server.Modules.Sampling;
using Scada.Server.Modules.CommunicationStatus;
using Scada.Server.Modules.Communication;
using Scada.Server.Modules.Alarms.Detection;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Scada.Server.Database;
using Scada.Server.Modules.EquipmentControl.Interlocks;
using Scada.Server.Modules.Points;
using Scada.Server.Tests.Alarms;
using Scada.Server.Tests.Database;
using Scada.Server.Tests.EquipmentControl.Interlocks;
using Scada.Server.Tests.Licensing;

namespace Scada.Server.Tests.Sampling;

/// <summary>需要 PostgreSQL：設定 SCADA_SITE_TEST_CONNECTION 時執行。以模擬協定的兩個點位逐輪採集。</summary>
public sealed class SamplingWorkerPostgresTests
{
    [SkippableFact]
    public async Task SavedReadingsBecomeCurrentAndCompleteTheRound()
    {
        await using Site site = await Site.CreateAsync();

        await site.RoundAsync(1);

        Assert.Equal(1, site.Current.Find(site.First)?.Value);
        Assert.Equal(1, await site.StoredAsync(site.First));
        Assert.NotNull(site.Progress.LastRound);
    }

    [SkippableFact]
    public async Task UnchangedRoundsOnlyCheckWhetherSettingsChanged()
    {
        await using Site site = await Site.CreateAsync();
        await site.RoundAsync(1);
        site.Database.ForgetTouchedTables();

        await site.RoundAsync(1);
        await site.RoundAsync(1);

        Assert.Equal(["scada_settings_changes"], site.Database.TouchedTables);
    }

    [SkippableFact]
    public async Task ReadingIsUsedWhileTheDatabaseIsDownAndSavedLater()
    {
        await using Site site = await Site.CreateAsync();
        await site.RoundAsync(1);

        site.Database.Unavailable = true;
        DateTime? saved = site.Progress.LastSaved;
        await site.RoundAsync(2);
        await site.RoundAsync(3);
        Assert.Equal(3, site.Current.Find(site.First)?.Value);
        Assert.Equal(saved, site.Progress.LastSaved);

        site.Database.Unavailable = false;
        await site.RoundAsync(3);
        Assert.Equal(3, site.Current.Find(site.First)?.Value);
        Assert.Equal(3, await site.StoredAsync(site.First));
    }

    [SkippableFact]
    public async Task DeletedPointDoesNotStopOtherReadingsFromBeingSaved()
    {
        await using Site site = await Site.CreateAsync();
        await using (ScadaDbContext database = site.Database.Open())
        {
            await database.Set<Point>().Where(point => point.Id == site.Second)
                .ExecuteUpdateAsync(setters => setters.SetProperty(point => point.Enabled, true));
        }

        await site.RoundAsync(1);
        await using (ScadaDbContext database = site.Database.Open())
        {
            await database.Set<PointSample>().Where(sample => sample.PointId == site.First).ExecuteDeleteAsync();
            await database.Set<PointBinding>().Where(binding => binding.PointId == site.First).ExecuteDeleteAsync();
            await database.Set<Point>().Where(point => point.Id == site.First).ExecuteDeleteAsync();
        }

        await site.RoundAsync(2);
        Assert.Equal(2, await site.StoredAsync(site.Second));
    }

    [SkippableFact]
    public async Task NewlyEnabledPointIsReadInTheNextRound()
    {
        await using Site site = await Site.CreateAsync();
        await site.RoundAsync(1);
        Assert.Null(site.Current.Find(site.Second));

        await using ScadaDbContext database = site.Database.Open();
        await database.Set<Point>().Where(point => point.Id == site.Second)
            .ExecuteUpdateAsync(setters => setters.SetProperty(point => point.Enabled, true));
        await site.RoundAsync(1);

        Assert.Equal(1, site.Current.Find(site.Second)?.Value);
    }

    /// <summary>水電表依設定的週期記錄：數值沒有改變、設定重讀或重新啟動都不影響間隔。</summary>
    [SkippableFact]
    public async Task MeterIsRecordedEveryPeriodEvenWhenTheValueDoesNotChange()
    {
        await using Site site = await Site.CreateAsync();
        await site.MakeMeterAsync(periodSeconds: 60);

        for (int second = 0; second <= 185; second++)
        {
            if (second == 100)
            {
                site.Restart();
            }
            await site.RoundAsync(7);
        }

        await using ScadaDbContext database = site.Database.Open();
        DateTime[] recorded = await database.Set<PointSample>().Where(sample => sample.PointId == site.First && !sample.CurrentOnly)
            .OrderBy(sample => sample.SampledAt).Select(sample => sample.SampledAt).ToArrayAsync();
        Assert.Equal([60d, 60d, 60d], recorded.Skip(1).Zip(recorded, (later, earlier) => (later - earlier).TotalSeconds));
    }

    [SkippableFact]
    public async Task StoppedSamplingMarksPointsAndDoesNotCompleteARound()
    {
        await using Site site = await Site.CreateAsync();
        await site.RoundAsync(1);

        site.Permit.Allowed = false;
        await site.RoundAsync(1);

        Assert.Equal("disabled", site.Current.Find(site.First)?.Quality);
        Assert.Null(site.Progress.LastRound);
    }

    /// <summary>
    /// 三個背景工作只在看到變更記號時重讀設定；新增要讀的設定表而沒有加上觸發程序時，改了設定會延遲到定期檢查才生效。
    /// </summary>
    [SkippableFact]
    public async Task EverySettingsTableReadByTheWorkersNotesItsChanges()
    {
        await using Site site = await Site.CreateAsync();
        await using ScadaDbContext database = site.Database.Open();
        await site.MakeMeterAsync(periodSeconds: 60);
        site.Database.ForgetTouchedTables();
        await site.RoundAsync(1);
        await site.EvaluateAlarmsAndInterlocksAsync();

        string[] noted = await database.Database.SqlQueryRaw<string>("""
            SELECT tgrelid::regclass::text AS "Value" FROM pg_trigger WHERE tgname = 'scada_note_change'
            """).ToArrayAsync();
        string[] read = [.. site.Database.TouchedTables.Except(["scada_point_samples", "scada_settings_changes"])];
        Assert.Contains("scada_alarm_sources", read);
        Assert.Contains("scada_equipment_interlock_rules", read);
        Assert.Contains("scada_meter_sampling_defaults", read);
        Assert.Empty(read.Except(noted));
    }

    private sealed class Reader : IPointReader
    {
        public double Value { get; set; }

        public ValueTask<double?> ReadAsync(string address, CancellationToken cancellationToken) => ValueTask.FromResult<double?>(Value);
    }

    private sealed class Site(TemporaryDatabase database, ServiceProvider services) : IAsyncDisposable
    {
        private readonly WorkerClock clock = new();
        private readonly Reader reader = new();
        private readonly ModbusDriver modbus = new();
        private SamplingWorker? worker;

        public Guid First { get; } = Guid.NewGuid();
        public Guid Second { get; } = Guid.NewGuid();
        public TemporaryDatabase Database => database;
        public CurrentReadings Current { get; } = new();
        public SamplingProgress Progress { get; } = new();
        public TestRunPermit Permit { get; } = new();

        /// <summary>第一個點位啟用、第二個停用；尚未採集。</summary>
        public static async Task<Site> CreateAsync()
        {
            TemporaryDatabase temporary = await TemporaryDatabase.CreateAsync();
            ServiceCollection collection = new();
            temporary.AddTo(collection);
            collection.AddScoped<IAutomationAlarms, NoAutomationAlarms>();
            Site site = new(temporary, collection.BuildServiceProvider());
            Guid device = Guid.NewGuid();
            await using (ScadaDbContext setup = temporary.Open())
            {
                setup.Add(new Device(device, "ventilation", "Fixture", "simulation"));
                setup.AddRange(new Point(site.First, device, "First", true, false), new Point(site.Second, device, "Second", false, false));
                setup.AddRange(new PointBinding(site.First, "first"), new PointBinding(site.Second, "second"));
                await setup.SaveChangesAsync();
            }
            return site;
        }

        private IServiceScopeFactory Scopes => services.GetRequiredService<IServiceScopeFactory>();

        /// <summary>第一個點位改為水電表的讀值，並設定記錄週期。</summary>
        public async Task MakeMeterAsync(int periodSeconds)
        {
            await using ScadaDbContext open = database.Open();
            await open.Database.ExecuteSqlAsync($"""
                INSERT INTO scada_equipment (id, name, subsystem_id, revision) VALUES ({First}, 'Meter', 'energy', 0);
                INSERT INTO scada_equipment_points (point_id, equipment_id, display_order, off_text, on_text, unit, history_period_sec)
                    VALUES ({First}, {First}, 0, '', '', '', {periodSeconds});
                """);
        }

        /// <summary>模擬後端重新啟動：下一輪由資料庫接續。</summary>
        public void Restart()
        {
            worker?.Dispose();
            worker = null;
        }

        /// <summary>執行一輪採集並等它結束。</summary>
        public async Task RoundAsync(double value)
        {
            reader.Value = value;
            worker ??= new SamplingWorker(Scopes, reader, modbus, new BacnetDriver(TimeProvider.System), clock, new NoRealtimeUpdates(), Progress, Current,
                new CommunicationHealth(), new RawReadingCache(), Permit, NullLogger<SamplingWorker>.Instance);
            clock.Advance(TimeSpan.FromSeconds(1));
            await worker.RunRoundAsync(default);
        }

        /// <summary>警報與連動各判斷一次。</summary>
        public async Task EvaluateAlarmsAndInterlocksAsync()
        {
            WorkerClock alarmClock = new();
            using Scada.Server.Modules.Alarms.Detection.AlarmWorker alarms = new(Scopes, alarmClock, new NoRealtimeUpdates(), Progress, Current,
                NullLogger<Scada.Server.Modules.Alarms.Detection.AlarmWorker>.Instance);
            await alarmClock.WakeAsync(() => alarms.StartAsync(default));
            await alarms.StopAsync(default);
            WorkerClock interlockClock = new();
            using EquipmentInterlockWorker interlocks = new(Scopes, null!, new ConfigurationBuilder().Build(), interlockClock, Permit,
                Progress, Current, NullLogger<EquipmentInterlockWorker>.Instance);
            await interlockClock.WakeAsync(() => interlocks.StartAsync(default));
            await interlocks.StopAsync(default);
        }

        public async Task<double?> StoredAsync(Guid point)
        {
            await using ScadaDbContext open = database.Open();
            return await open.Set<PointSample>().Where(sample => sample.PointId == point)
                .OrderByDescending(sample => sample.SampledAt).Select(sample => sample.Value).FirstAsync();
        }

        public async ValueTask DisposeAsync()
        {
            worker?.Dispose();
            modbus.Dispose();
            await services.DisposeAsync();
            await database.DisposeAsync();
        }
    }
}

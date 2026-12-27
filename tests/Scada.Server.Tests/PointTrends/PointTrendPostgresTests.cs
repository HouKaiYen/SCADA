using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Microsoft.Extensions.Configuration;
using Scada.Server.Tests.Database;
using Scada.Server.Database;
using Scada.Server.Modules.PointTrends;
using Scada.Server.Modules.Points;

namespace Scada.Server.Tests.PointTrends;

/// <summary>需要 PostgreSQL：設定 SCADA_SITE_TEST_CONNECTION 時執行；本機未設定時略過，CI 未設定時失敗。</summary>
public sealed class PointTrendPostgresTests
{
    /// <summary>2026-12-26 00:00（台北）。</summary>
    private static readonly DateTime Midnight = new(2026, 12, 25, 16, 0, 0, DateTimeKind.Utc);

    private sealed class FixedClock(DateTime now) : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => new(now);
    }

    private sealed record Site(ScadaDbContext Database, Guid Point)
    {
        public PointHourStore Hours { get; } = new(Database);

        public Task<int> SampleAsync(DateTime at, double? value) => Database.Database.ExecuteSqlAsync($"""
            INSERT INTO scada_point_samples (point_id, sampled_at, value, quality)
            VALUES ({Point}, {at}, {value}, {(value is null ? "communicationLost" : "good")})
            """);

        public Task<int> RecordedAsync(DateTime from, DateTime to) => Database.Database.ExecuteSqlAsync($"""
            INSERT INTO scada_point_recordings (point_id, started_at, recorded_until) VALUES ({Point}, {from}, {to})
            """);

        public async Task<PointTrend> TrendAsync(string period, DateOnly date, DateTime now) =>
            Assert.IsType<PointTrend>((await new PointTrendService(Database, Hours,
                new ConfigurationBuilder().AddInMemoryCollection([new("Site:TimeZone", "Asia/Taipei")]).Build(),
                new FixedClock(now)).ReadAsync(Point, period, date, default)).Data);
    }

    [SkippableFact]
    public Task AveragesAreWeightedByHowLongAValueLasted() => RunAsync(async site =>
    {
        await site.RecordedAsync(Midnight, Midnight.AddHours(2));
        await site.SampleAsync(Midnight, 20);
        await site.SampleAsync(Midnight.AddMinutes(45), 28);

        await site.Hours.SummarizeAsync(site.Point, Midnight.AddHours(2), default);

        PointHour[] hours = await site.Database.Set<PointHour>().Where(hour => hour.PointId == site.Point)
            .OrderBy(hour => hour.HourAt).ToArrayAsync();
        Assert.Equal(2, hours.Length);
        Assert.Equal((20, 22, 28, 3600), (hours[0].Minimum, hours[0].Average, hours[0].Maximum, hours[0].GoodSeconds));
        // 下一小時沒有新讀值，沿用最後一筆
        Assert.Equal((28, 28, 28), (hours[1].Minimum, hours[1].Average, hours[1].Maximum));
    });

    [SkippableFact]
    public Task LostCommunicationAndDowntimeBreakTheCurve() => RunAsync(async site =>
    {
        // 08:30 到 11:30 停機；重新啟動後數值相同，不會多存一筆。13:00 到 14:00 通訊中斷
        await site.RecordedAsync(Midnight, Midnight.AddHours(8.5));
        await site.RecordedAsync(Midnight.AddHours(11.5), Midnight.AddHours(24));
        await site.SampleAsync(Midnight, 20);
        await site.SampleAsync(Midnight.AddHours(13), null);
        await site.SampleAsync(Midnight.AddHours(14), 30);

        PointTrend trend = await site.TrendAsync("day", new(2026, 12, 26), Midnight.AddDays(2));

        Assert.Equal(288, trend.Points.Count);
        double?[] averages = [.. trend.Points.Select(point => point.Average)];
        Assert.Equal(20, averages[(8 * 12) + 5]);
        Assert.All(averages[((8 * 12) + 6)..((11 * 12) + 6)], Assert.Null);
        Assert.Equal(20, averages[(11 * 12) + 6]);
        Assert.All(averages[(13 * 12)..(14 * 12)], Assert.Null);
        Assert.Equal(30, averages[^1]);
        Assert.Equal((20, 30), (trend.Minimum, trend.Maximum));
        // 20 度 10 小時、30 度 10 小時
        Assert.Equal(25, trend.Average!.Value, 6);
    });

    [SkippableFact]
    public Task MonthAndYearUseTheHourlyFiguresAndTheUnfinishedHours() => RunAsync(async site =>
    {
        await site.RecordedAsync(Midnight, Midnight.AddHours(30));
        await site.SampleAsync(Midnight, 10);
        await site.SampleAsync(Midnight.AddHours(24), 40);
        await site.Hours.SummarizeAsync(site.Point, Midnight.AddHours(24), default);

        DateTime now = Midnight.AddHours(30);
        PointTrend month = await site.TrendAsync("month", new(2026, 12, 26), now);
        Assert.Equal(744, month.Points.Count);
        Assert.Equal(30, month.Points.Count(point => point.Average is not null));
        Assert.Equal(40, month.Points[(25 * 24) + 24 + 5].Average);
        Assert.Null(month.Points[(25 * 24) + 24 + 6].Average);

        PointTrend year = await site.TrendAsync("year", new(2026, 1, 1), now);
        Assert.Equal([10, 40], year.Points.Where(point => point.Average is not null).Select(point => point.Average!.Value));
        Assert.Equal(16, year.Average!.Value, 6);
        Assert.Equal(month.Average!.Value, year.Average!.Value, 6);
    });

    [SkippableFact]
    public Task SummarizingAgainGivesTheSameResultAndCatchesUpAfterDowntime() => RunAsync(async site =>
    {
        await site.RecordedAsync(Midnight, Midnight.AddHours(6));
        await site.SampleAsync(Midnight, 10);
        await site.Hours.SummarizeAsync(site.Point, Midnight.AddHours(2), default);
        // 02:00 之前存入但當時尚未整理到的讀值
        await site.SampleAsync(Midnight.AddHours(1.5), 30);

        await site.Hours.SummarizeAsync(site.Point, Midnight.AddHours(6), default);
        PointHour[] once = await HoursAsync();
        await site.Hours.SummarizeAsync(site.Point, Midnight.AddHours(6), default);

        Assert.Equal([10, 20, 30, 30, 30, 30], once.Select(hour => hour.Average));
        Assert.Equal(once, await HoursAsync());

        Task<PointHour[]> HoursAsync() => site.Database.Set<PointHour>().AsNoTracking()
            .Where(hour => hour.PointId == site.Point).OrderBy(hour => hour.HourAt).ToArrayAsync();
    });

    [SkippableFact]
    public Task ReadingsFromBeforeTheUpdateAreIncluded() => RunAsync(async site =>
    {
        // 更新前每 30 分鐘一筆，中間停了 5 小時；更新後才開始有記錄時段
        foreach (double hour in new[] { 0, 0.5, 1, 6, 6.5, 7 })
        {
            await site.SampleAsync(Midnight.AddHours(hour), 10);
        }
        await site.RecordedAsync(Midnight.AddHours(7.5), Midnight.AddHours(9));

        await site.Hours.SummarizeAsync(site.Point, Midnight.AddHours(9), default);

        Assert.Equal([0, 6, 7, 8], await site.Database.Set<PointHour>().Where(hour => hour.PointId == site.Point)
            .OrderBy(hour => hour.HourAt).Select(hour => hour.HourAt).ToArrayAsync()
            is { } hours ? hours.Select(hour => (hour - Midnight).TotalHours) : []);
    });

    [SkippableFact]
    public Task RecordingContinuesUntilItStopsForAWhile() => RunAsync(async site =>
    {
        PointRecordingStore recordings = new(site.Database);
        await recordings.ExtendAsync([site.Point], Midnight, default);
        await recordings.ExtendAsync([site.Point], Midnight.AddMinutes(1), default);
        await recordings.ExtendAsync([site.Point], Midnight.AddMinutes(2), default);
        // 停機一小時後恢復
        await recordings.ExtendAsync([site.Point], Midnight.AddMinutes(62), default);
        await recordings.ExtendAsync([site.Point], Midnight.AddMinutes(63), default);
        // 改為不記錄後不再延長
        await recordings.ExtendAsync([], Midnight.AddMinutes(64), default);

        Assert.Equal([(0, 2), (62, 63)], (await site.Database.Set<PointRecording>().AsNoTracking()
            .Where(item => item.PointId == site.Point).OrderBy(item => item.StartedAt).ToArrayAsync())
            .Select(item => ((int)(item.StartedAt - Midnight).TotalMinutes, (int)(item.RecordedUntil - Midnight).TotalMinutes)));
    });

    [SkippableFact]
    public Task APeriodWithoutDataTellsWhenRecordingStarted() => RunAsync(async site =>
    {
        await site.RecordedAsync(Midnight, Midnight.AddHours(1));
        await site.SampleAsync(Midnight, 10);

        PointTrend trend = await site.TrendAsync("month", new(2026, 11, 1), Midnight.AddHours(1));

        Assert.Null(trend.Average);
        Assert.All(trend.Points, point => Assert.Null(point.Average));
        Assert.Equal(Midnight, trend.RecordedFrom);
    });

    /// <summary>變更全部復原，不留在共用的測試資料庫。</summary>
    private static async Task RunAsync(Func<Site, Task> verify)
    {
        string? connection = Environment.GetEnvironmentVariable("SCADA_SITE_TEST_CONNECTION");
        Assert.False(connection is null && Environment.GetEnvironmentVariable("CI") == "true",
            "CI 未設定 SCADA_SITE_TEST_CONNECTION，PostgreSQL 情境不得略過。");
        Skip.If(connection is null, "未設定 SCADA_SITE_TEST_CONNECTION，略過 PostgreSQL 情境。");
        await using ScadaDbContext database = new(new DbContextOptionsBuilder<ScadaDbContext>().UseNpgsql(connection).Options);
        await SharedDatabase.MigrateAsync(database);
        await using IDbContextTransaction transaction = await database.Database.BeginTransactionAsync();
        Guid device = Guid.NewGuid();
        Guid point = Guid.NewGuid();
        database.Add(new Device(device, "ventilation", "Fixture module", "simulation"));
        await database.SaveChangesAsync();
        database.Add(new Point(point, device, "送風溫度", true, false));
        await database.SaveChangesAsync();
        database.ChangeTracker.Clear();
        await verify(new(database, point));
    }
}

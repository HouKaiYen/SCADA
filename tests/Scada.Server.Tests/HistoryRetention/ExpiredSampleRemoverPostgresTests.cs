using Scada.Server.Modules.Reliability.Calculation;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Time.Testing;
using Scada.Server.Database;
using Scada.Server.Modules.HistoryRetention;
using Scada.Server.Modules.Points;
using Scada.Server.Modules.PointTrends;
using Scada.Server.Modules.Reliability;
using Scada.Server.Tests.Database;

namespace Scada.Server.Tests.HistoryRetention;

public sealed class ExpiredSampleRemoverPostgresTests
{
    private static readonly DateTime Now = new(2026, 12, 27, 0, 0, 0, DateTimeKind.Utc);

    /// <summary>點位再多，沒有過期資料時的查詢次數也相同。</summary>
    [SkippableFact]
    public async Task QueriesDoNotGrowWithThePoints()
    {
        await using Site site = await Site.CreateAsync();
        await site.AddPointsAsync(2);
        await site.RemoveAsync();
        int few = site.LastCommands;

        await site.AddPointsAsync(60);
        Assert.Equal(0, await site.RemoveAsync());

        Assert.Equal(few, site.LastCommands);
    }

    /// <summary>保留期限前的最後一筆，更早的分批刪除；期限內的不動。</summary>
    [SkippableFact]
    public async Task KeepsTheLastReadingBeforeTheLimit()
    {
        await using Site site = await Site.CreateAsync();
        Guid[] points = await site.AddPointsAsync(3);
        DateTime limit = Now.AddYears(-3);
        await using (ScadaDbContext open = site.Database.Open())
        {
            // 第一個點位超過一批的筆數；第二個只有期限前一筆；第三個期限前最後一筆只供目前值使用
            await open.Database.ExecuteSqlAsync($"""
                INSERT INTO scada_point_samples (point_id, sampled_at, value, quality)
                SELECT {points[0]}, {limit} - n * interval '1 minute', n, 'good' FROM generate_series(1, 12000) n
                """);
            open.AddRange(new PointSample(points[0], limit.AddDays(1), 7, "good"),
                new PointSample(points[1], limit.AddYears(-1), 1, "good"),
                new PointSample(points[2], limit.AddDays(-3), 1, "good"), new PointSample(points[2], limit.AddDays(-2), 2, "good"),
                new PointSample(points[2], limit.AddDays(-1), 3, "good") { CurrentOnly = true });
            await open.SaveChangesAsync();
        }

        Assert.Equal(12000, await site.RemoveAsync());

        await using ScadaDbContext database = site.Database.Open();
        (Guid, DateTime)[] left = [.. (await database.Set<PointSample>().ToListAsync())
            .Select(sample => (sample.PointId, sample.SampledAt)).OrderBy(item => Array.IndexOf(points, item.PointId)).ThenBy(item => item.SampledAt)];
        Assert.Equal([(points[0], limit.AddMinutes(-1)), (points[0], limit.AddDays(1)), (points[1], limit.AddYears(-1)),
            (points[2], limit.AddDays(-2)), (points[2], limit.AddDays(-1))], left);
        Assert.Equal(0, await site.RemoveAsync());
    }

    /// <summary>電表與一般點位各依自己的年數，每小時統計與記錄時段的期限相同。</summary>
    [SkippableFact]
    public async Task MetersFollowTheirOwnLimit()
    {
        await using Site site = await Site.CreateAsync();
        Guid[] points = await site.AddPointsAsync(2);
        (Guid meter, Guid other) = (points[0], points[1]);
        DateTime old = Now.AddYears(-4);
        await using (ScadaDbContext open = site.Database.Open())
        {
            await open.Database.ExecuteSqlAsync($"""
                INSERT INTO scada_equipment (id, name, subsystem_id, revision) VALUES ({meter}, 'Meter', 'energy', 0);
                INSERT INTO scada_equipment_points (point_id, equipment_id, display_order, off_text, on_text, unit)
                    VALUES ({meter}, {meter}, 0, '', '', '');
                """);
            open.Add(new HistoryRetentionSettings { PointYears = 3, EnergyYears = 5 });
            foreach (Guid point in points)
            {
                open.AddRange(new PointSample(point, old, 1, "good"), new PointSample(point, old.AddDays(1), 2, "good"),
                    new PointHour(point, old, 1, 1, 1, 3600), new PointHour(point, Now.AddYears(-1), 1, 1, 1, 3600),
                    new PointRecording(point, old, old.AddDays(1)), new PointRecording(point, Now.AddYears(-3).AddDays(-1), Now));
            }
            await open.SaveChangesAsync();
        }

        Assert.Equal(1, await site.RemoveAsync());

        await using ScadaDbContext database = site.Database.Open();
        Assert.Equal((2, 2, 2), await CountsAsync(meter));
        Assert.Equal((1, 1, 1), await CountsAsync(other));

        async Task<(int, int, int)> CountsAsync(Guid point) => (
            await database.Set<PointSample>().CountAsync(item => item.PointId == point),
            await database.Set<PointHour>().CountAsync(item => item.PointId == point),
            await database.Set<PointRecording>().CountAsync(item => item.PointId == point));
    }

    private sealed class Site : IAsyncDisposable
    {
        private readonly Guid device = Guid.NewGuid();
        private readonly ServiceProvider services;

        private Site(TemporaryDatabase database, ServiceProvider services) => (Database, this.services) = (database, services);

        public TemporaryDatabase Database { get; }

        /// <summary>最近一次清理對資料庫下的指令數。</summary>
        public int LastCommands { get; private set; }

        public static async Task<Site> CreateAsync()
        {
            TemporaryDatabase temporary = await TemporaryDatabase.CreateAsync();
            ServiceCollection collection = new();
            temporary.AddTo(collection);
            collection.AddSingleton<TimeProvider>(new FakeTimeProvider(new DateTimeOffset(Now)));
            collection.AddMemoryCache();
            collection.AddScoped<ReliabilityTotals>().AddScoped<ReliabilityReader>().AddScoped<ReliabilityService>().AddScoped<ExpiredSampleRemover>();
            Site site = new(temporary, collection.BuildServiceProvider());
            await using ScadaDbContext setup = temporary.Open();
            setup.Add(new Device(site.device, "ventilation", "Fixture", "simulation"));
            await setup.SaveChangesAsync();
            return site;
        }

        public async Task<Guid[]> AddPointsAsync(int count)
        {
            Guid[] ids = [.. Enumerable.Range(0, count).Select(_ => Guid.NewGuid())];
            await using ScadaDbContext open = Database.Open();
            open.AddRange(ids.Select(id => new Point(id, device, $"Point {id}", true, false)));
            await open.SaveChangesAsync();
            return ids;
        }

        public async Task<int> RemoveAsync()
        {
            Database.ForgetTouchedTables();
            await using AsyncServiceScope scope = services.CreateAsyncScope();
            int removed = await scope.ServiceProvider.GetRequiredService<ExpiredSampleRemover>().RemoveAsync(default);
            LastCommands = Database.Commands;
            return removed;
        }

        public async ValueTask DisposeAsync()
        {
            await services.DisposeAsync();
            await Database.DisposeAsync();
        }
    }
}

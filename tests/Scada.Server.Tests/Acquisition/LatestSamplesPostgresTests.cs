using Scada.Server.Tests.Database;
using Scada.Server.Modules.Acquisition.History;
using System.Data.Common;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Scada.Server.Database;
using Scada.Server.Modules.Acquisition;
using Scada.Server.Modules.Points;

namespace Scada.Server.Tests.Acquisition;

/// <summary>
/// 需要 PostgreSQL：設定 SCADA_SITE_TEST_CONNECTION 時執行（與案場資料表測試共用專用測試資料庫）。
/// 本機未設定時略過；CI（環境變數 CI=true）未設定時失敗。
/// </summary>
public sealed class LatestSamplesPostgresTests
{
    private static readonly DateTime Start = new(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc);

    [SkippableFact]
    public async Task LatestSampleOfEachPointIsReadWithoutScanningHistory()
    {
        string? connection = Environment.GetEnvironmentVariable("SCADA_SITE_TEST_CONNECTION");
        Assert.False(connection is null && Environment.GetEnvironmentVariable("CI") == "true",
            "CI 未設定 SCADA_SITE_TEST_CONNECTION，PostgreSQL 情境不得略過。");
        Skip.If(connection is null, "未設定 SCADA_SITE_TEST_CONNECTION，略過 PostgreSQL 情境。");
        await using ScadaDbContext database = new(new DbContextOptionsBuilder<ScadaDbContext>().UseNpgsql(connection).Options);
        await SharedDatabase.MigrateAsync(database);

        // 變更全部復原，不在共用的測試資料庫留下大量樣本
        await using IDbContextTransaction transaction = await database.Database.BeginTransactionAsync();
        Guid device = Guid.NewGuid();
        Guid recorded = Guid.NewGuid();
        Guid empty = Guid.NewGuid();
        Guid other = Guid.NewGuid();
        database.Add(new Device(device, "ventilation", "Fixture module", "simulation"));
        database.AddRange(new Point(recorded, device, "40001", true, false), new Point(empty, device, "40002", true, false),
            new Point(other, device, "40003", true, false));
        await database.SaveChangesAsync();
        await database.Database.ExecuteSqlAsync($"""
            INSERT INTO scada_point_samples (point_id, sampled_at, value, quality, current_only)
            SELECT point, {Start} + make_interval(mins => step), step, 'good', step = 20000
            FROM unnest({new[] { recorded, other }}) AS point CROSS JOIN generate_series(1, 20000) AS step
            """);
        await database.Database.ExecuteSqlAsync($"ANALYZE scada_point_samples");
        await database.Database.ExecuteSqlAsync($"ANALYZE scada_points");

        Guid[] wanted = [recorded, empty];
        await AssertLatestAsync(LatestSamples.All(database), 20000);
        await AssertLatestAsync(LatestSamples.Of(database, wanted), 20000);
        await AssertLatestAsync(LatestSamples.Kept(database), 19999);
        Assert.Equal([recorded], await LatestSamples.Of(database, wanted).Select(sample => sample.PointId).ToListAsync());

        async Task AssertLatestAsync(IQueryable<PointSample> latest, double expected)
        {
            var query = database.Set<Point>().AsNoTracking().Where(point => wanted.Contains(point.Id))
                .Select(point => new { point.Id, Latest = latest.SingleOrDefault(sample => sample.PointId == point.Id) });
            Dictionary<Guid, PointSample?> rows = await query.ToDictionaryAsync(row => row.Id, row => row.Latest);
            Assert.Equal(expected, rows[recorded]?.Value);
            Assert.Null(rows[empty]);

            string plan = await ExplainAsync(query);
            Assert.DoesNotContain("Seq Scan on scada_point_samples", plan);
        }

        async Task<string> ExplainAsync(IQueryable query)
        {
            await using DbCommand command = query.CreateDbCommand();
            command.Transaction = database.Database.CurrentTransaction!.GetDbTransaction();
            command.CommandText = "EXPLAIN " + command.CommandText;
            await using DbDataReader reader = await command.ExecuteReaderAsync();
            List<string> lines = [];
            while (await reader.ReadAsync())
            {
                lines.Add(reader.GetString(0));
            }
            return string.Join('\n', lines);
        }
    }
}

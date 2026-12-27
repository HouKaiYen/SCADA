using Scada.Server.Modules.Energy.Meters;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Reliability;

namespace Scada.Server.Modules.HistoryRetention;

/// <summary>刪除超過保存期限的歷史讀值、它的每小時統計與記錄時段。</summary>
internal sealed class ExpiredSamples(ScadaDbContext database, ReliabilityService reliability, TimeProvider clock)
{
    /// <summary>每批各自提交，避免長時間占用資料表影響採集。</summary>
    private const int BatchSize = 5000;

    /// <summary>每批最多涵蓋的點位數，避免重複檢查已刪完的點位。</summary>
    private const int BatchPoints = 500;

    /// <summary>點位很多而磁碟較慢時，找出過期點位可能超過預設的 30 秒；查詢不鎖定資料表。</summary>
    private static readonly TimeSpan QueryTimeout = TimeSpan.FromMinutes(5);

    /// <summary>每個點位的期限：{0} 為一般點位，{1} 為能源管理設備的點位。</summary>
    private const string Limits = $$"""
        SELECT point.id, CASE WHEN EXISTS (
            SELECT 1 FROM scada_equipment_points setting JOIN scada_equipment equipment ON equipment.id = setting.equipment_id
            WHERE setting.point_id = point.id AND equipment.subsystem_id = '{{MeterCatalog.Subsystem}}') THEN {1} ELSE {0} END AS cutoff
        FROM scada_points point
        """;

    /// <summary>讀值只在改變時寫入，因此保留期限前的最後一筆，期限起點的值與目前值才不會消失。</summary>
    private static readonly HistoryTable Samples = new($"""
        SELECT limits.id AS "PointId", kept.at AS "Before" FROM ({Limits}) limits
        CROSS JOIN LATERAL (SELECT max(sample.sampled_at) AS at FROM scada_point_samples sample
            WHERE sample.point_id = limits.id AND sample.sampled_at < limits.cutoff AND NOT sample.current_only) kept
        WHERE EXISTS (SELECT 1 FROM scada_point_samples older WHERE older.point_id = limits.id AND older.sampled_at < kept.at)
        """, """
        DELETE FROM scada_point_samples WHERE (point_id, sampled_at) IN (
            SELECT expired.id, old.sampled_at FROM unnest({0}, {1}) AS expired(id, before)
            CROSS JOIN LATERAL (SELECT sampled_at FROM scada_point_samples
                WHERE point_id = expired.id AND sampled_at < expired.before LIMIT {2}) old
            LIMIT {2})
        """);

    private static readonly HistoryTable Hours = new($"""
        SELECT limits.id AS "PointId", limits.cutoff AS "Before" FROM ({Limits}) limits
        WHERE EXISTS (SELECT 1 FROM scada_point_hours older WHERE older.point_id = limits.id AND older.hour_at < limits.cutoff)
        """, """
        DELETE FROM scada_point_hours WHERE (point_id, hour_at) IN (
            SELECT expired.id, old.hour_at FROM unnest({0}, {1}) AS expired(id, before)
            CROSS JOIN LATERAL (SELECT hour_at FROM scada_point_hours
                WHERE point_id = expired.id AND hour_at < expired.before LIMIT {2}) old
            LIMIT {2})
        """);

    private static readonly HistoryTable Recordings = new($"""
        SELECT limits.id AS "PointId", limits.cutoff AS "Before" FROM ({Limits}) limits
        WHERE EXISTS (SELECT 1 FROM scada_point_recordings older
            WHERE older.point_id = limits.id AND older.recorded_until < limits.cutoff)
        """, """
        DELETE FROM scada_point_recordings WHERE (point_id, started_at) IN (
            SELECT expired.id, old.started_at FROM unnest({0}, {1}) AS expired(id, before)
            CROSS JOIN LATERAL (SELECT started_at FROM scada_point_recordings
                WHERE point_id = expired.id AND recorded_until < expired.before LIMIT {2}) old
            LIMIT {2})
        """);

    /// <summary>先保存可靠度累計再分批刪除，中途停止時下次可以接續。回傳刪除的讀值筆數。</summary>
    public async Task<int> RemoveAsync(CancellationToken token)
    {
        HistoryRetentionSettings settings = await database.Set<HistoryRetentionSettings>().AsNoTracking()
            .SingleOrDefaultAsync(token) ?? new();
        DateTime now = clock.GetUtcNow().UtcDateTime;
        DateTime pointCutoff = now.AddYears(-settings.PointYears);
        DateTime energyCutoff = now.AddYears(-settings.EnergyYears);

        // 一律累計到較晚的界線，點位曾改接到另一類設備時也不會漏算
        await reliability.CarryForwardAsync(pointCutoff > energyCutoff ? pointCutoff : energyCutoff, token);

        database.Database.SetCommandTimeout(QueryTimeout);
        int removed = await RemoveAsync(Samples, pointCutoff, energyCutoff, token);
        await RemoveAsync(Hours, pointCutoff, energyCutoff, token);
        await RemoveAsync(Recordings, pointCutoff, energyCutoff, token);
        return removed;
    }

    /// <summary>先以一次查詢找出有過期資料的點位，再只處理這些點位，查詢次數不隨點位數增加。</summary>
    private async Task<int> RemoveAsync(HistoryTable table, DateTime pointCutoff, DateTime energyCutoff, CancellationToken token)
    {
        List<Expired> expired = await database.Database.SqlQueryRaw<Expired>(table.Find, pointCutoff, energyCutoff).ToListAsync(token);
        int removed = 0;
        foreach (Expired[] points in expired.Chunk(BatchPoints))
        {
            Guid[] ids = [.. points.Select(point => point.PointId)];
            DateTime[] before = [.. points.Select(point => point.Before)];
            int batch;
            do
            {
                batch = await database.Database.ExecuteSqlRawAsync(table.Delete, [ids, before, BatchSize], token);
                removed += batch;
            }
            while (batch == BatchSize);
        }

        return removed;
    }

    /// <summary>一張歷史資料表：找出有過期資料的點位，以及刪除一批的指令。</summary>
    private sealed record HistoryTable(string Find, string Delete);

    /// <summary>早於 <paramref name="Before"/> 的資料可以刪除。</summary>
    private sealed record Expired(Guid PointId, DateTime Before);
}

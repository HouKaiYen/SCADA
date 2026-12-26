using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;

namespace Scada.Server.Modules.PointTrends;

/// <summary>保存各點位實際持續記錄的時段。</summary>
internal sealed class PointRecordingStore(ScadaDbContext database)
{
    /// <summary>超過這段時間沒有確認仍在記錄，就視為中斷。</summary>
    private static readonly TimeSpan Tolerance = TimeSpan.FromMinutes(3);

    /// <summary>更新前的讀值沒有記錄時段；相鄰兩筆相隔超過這段時間即視為中斷。</summary>
    private static readonly TimeSpan LongestPastGap = TimeSpan.FromHours(1);

    /// <summary>這些點位在 <paramref name="at"/> 仍在記錄：延長目前這一段，中斷過的另起一段。</summary>
    public Task ExtendAsync(Guid[] points, DateTime at, CancellationToken token) =>
        database.Database.ExecuteSqlAsync($"""
            WITH extended AS (
                UPDATE scada_point_recordings SET recorded_until = {at}
                WHERE point_id = ANY({points}) AND recorded_until >= {at - Tolerance} AND recorded_until <= {at}
                RETURNING point_id
            )
            INSERT INTO scada_point_recordings (point_id, started_at, recorded_until)
            SELECT point.id, {at}, {at} FROM scada_points AS point
            WHERE point.id = ANY({points}) AND point.id NOT IN (SELECT point_id FROM extended)
            ON CONFLICT DO NOTHING
            """, token);

    /// <summary>由更新前保存的讀值推得當時的記錄時段，只補第一段之前的部分。</summary>
    public Task AddPastAsync(Guid point, CancellationToken token) =>
        database.Database.ExecuteSqlAsync($"""
            WITH first AS (
                SELECT COALESCE(MIN(started_at), 'infinity') AS started_at FROM scada_point_recordings WHERE point_id = {point}
            ), samples AS (
                SELECT sample.sampled_at, lead(sample.sampled_at, 1, NULLIF(first.started_at, 'infinity'))
                    OVER (ORDER BY sample.sampled_at) AS next_at
                FROM scada_point_samples AS sample CROSS JOIN first
                WHERE sample.point_id = {point} AND NOT sample.current_only AND sample.sampled_at < first.started_at
            ), pieces AS (
                SELECT sampled_at, next_at, next_at - sampled_at <= {LongestPastGap} AS continues,
                    COUNT(*) FILTER (WHERE next_at - sampled_at > {LongestPastGap})
                        OVER (ORDER BY sampled_at ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING) AS part
                FROM samples
            )
            INSERT INTO scada_point_recordings (point_id, started_at, recorded_until)
            SELECT {point}, MIN(sampled_at), MAX(next_at) FILTER (WHERE continues)
            FROM pieces GROUP BY part HAVING BOOL_OR(continues)
            ON CONFLICT DO NOTHING
            """, token);
}

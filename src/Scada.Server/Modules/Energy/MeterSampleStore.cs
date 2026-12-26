using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;

namespace Scada.Server.Modules.Energy;

/// <summary>水電表取樣歷史的彙總查詢，全部在資料庫內完成。</summary>
internal sealed class MeterSampleStore(ScadaDbContext database)
{
    private sealed record Bucket(DateTime At, double Value);

    private sealed record PointBucket(Guid PointId, DateTime At, double Value);

    private sealed record Reading(Guid PointId, double? Value);

    /// <summary>瞬時量：各點位在區間內的平均，再跨點位相加；沒有正常讀值的點位不計入。</summary>
    public async Task<Dictionary<DateTime, double>> AveragesAsync(Guid[] points, DateTime from, DateTime to, TimeSpan step,
        DateTime origin, CancellationToken token)
    {
        return await database.Database.SqlQuery<Bucket>($"""
            SELECT bucket AS "At", SUM(average) AS "Value"
            FROM (
                SELECT point_id, date_bin({step}, sampled_at, {origin}) AS bucket, AVG(value) AS average
                FROM scada_point_samples
                WHERE point_id = ANY({points}) AND sampled_at >= {from} AND sampled_at <= {to} AND quality = 'good'
                GROUP BY point_id, bucket
            ) AS points
            GROUP BY bucket
            """).ToDictionaryAsync(row => row.At, row => row.Value, token);
    }

    /// <summary>
    /// 累計讀值的區間用量：相鄰兩筆都正常且沒有倒退（換表、歸零）才計入，歸在後一筆所在區間，
    /// 規則同 EnergyUsageTrend；起點前的最後一筆作為第一段的基準。
    /// </summary>
    public async Task<Dictionary<DateTime, double>> IncreasesAsync(Guid[] points, DateTime from, DateTime to, TimeSpan step,
        DateTime origin, CancellationToken token)
    {
        return (await PointIncreasesAsync(points, from, to, step, origin, token)).SelectMany(item => item)
            .GroupBy(item => item.At).ToDictionary(group => group.Key, group => group.Sum(item => item.Value));
    }

    /// <summary>同 IncreasesAsync，但各點位分開回傳。</summary>
    public async Task<ILookup<Guid, HourUsage>> PointIncreasesAsync(Guid[] points, DateTime from, DateTime to, TimeSpan step,
        DateTime origin, CancellationToken token)
    {
        return (await database.Database.SqlQuery<PointBucket>($"""
            WITH samples AS (
                SELECT chosen.point_id, sample.sampled_at, sample.value, sample.quality
                FROM unnest({points}) AS chosen(point_id)
                CROSS JOIN LATERAL (
                    (SELECT sampled_at, value, quality FROM scada_point_samples
                     WHERE point_id = chosen.point_id AND sampled_at < {from}
                     ORDER BY sampled_at DESC LIMIT 1)
                    UNION ALL
                    (SELECT sampled_at, value, quality FROM scada_point_samples
                     WHERE point_id = chosen.point_id AND sampled_at >= {from} AND sampled_at <= {to})
                ) AS sample
            ), pairs AS (
                SELECT point_id, sampled_at, value, quality,
                    lag(value) OVER previous AS previous_value, lag(quality) OVER previous AS previous_quality
                FROM samples
                WINDOW previous AS (PARTITION BY point_id ORDER BY sampled_at)
            )
            SELECT point_id AS "PointId", date_bin({step}, sampled_at, {origin}) AS "At",
                SUM(value - previous_value) AS "Value"
            FROM pairs
            WHERE sampled_at >= {from} AND quality = 'good' AND previous_quality = 'good'
                AND previous_value >= 0 AND value >= previous_value
            GROUP BY 1, 2
            """).ToListAsync(token)).ToLookup(row => row.PointId, row => new HourUsage(row.At, row.Value));
    }

    /// <summary>各點位目前的讀值；最新一筆不是正常讀值時不列出。</summary>
    public async Task<Dictionary<Guid, double>> LatestAsync(Guid[] points, CancellationToken token)
    {
        List<Reading> readings = await database.Database.SqlQuery<Reading>($"""
            SELECT chosen.point_id AS "PointId", sample.value AS "Value"
            FROM unnest({points}) AS chosen(point_id)
            CROSS JOIN LATERAL (
                SELECT value FROM scada_point_samples
                WHERE point_id = chosen.point_id ORDER BY sampled_at DESC LIMIT 1
            ) AS sample
            """).ToListAsync(token);
        return readings.Where(item => item.Value.HasValue).ToDictionary(item => item.PointId, item => item.Value!.Value);
    }

    /// <summary>指定時刻時已經有讀值的點位。</summary>
    public async Task<HashSet<Guid>> RecordedByAsync(Guid[] points, DateTime at, CancellationToken token)
    {
        return [.. await database.Database.SqlQuery<Guid>($"""
            SELECT chosen.point_id AS "Value"
            FROM unnest({points}) AS chosen(point_id)
            WHERE EXISTS (SELECT 1 FROM scada_point_samples
                WHERE point_id = chosen.point_id AND sampled_at <= {at} AND quality = 'good')
            """).ToListAsync(token)];
    }
}

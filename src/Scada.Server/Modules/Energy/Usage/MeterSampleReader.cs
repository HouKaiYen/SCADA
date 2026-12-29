using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Points;

namespace Scada.Server.Modules.Energy.Usage;

/// <summary>水電表取樣歷史的彙總查詢，全部在資料庫內完成。</summary>
internal sealed class MeterSampleReader(ScadaDbContext database)
{
    private sealed record Bucket(DateTime At, double Value, int Points);

    private sealed record PointBucket(Guid PointId, DateTime At, double Value);

    private sealed record Reading(Guid PointId, double? Value);

    /// <summary>瞬時量：各點位在區間內的平均，再跨點位相加；離線或沒有讀值的點位不計入。</summary>
    public async Task<Dictionary<DateTime, double>> AveragesAsync(Guid[] points, DateTime from, DateTime to, TimeSpan step,
        DateTime origin, CancellationToken token)
    {
        return (await TotalsAsync(points, from, to, step, origin, token)).ToDictionary(row => row.At, row => row.Value);
    }

    /// <summary>
    /// 總虛功率與功率因數（總功率的絕對值除以視在功率）。
    /// 計入功率與虛功率的點位數不同的區間，代表有成員缺少其中一項，不列出；沒有負載的區間沒有功率因數。
    /// </summary>
    public async Task<(Dictionary<DateTime, double> Reactive, Dictionary<DateTime, double> Factor)> ReactiveAsync(
        Guid[] powerPoints, Guid[] reactivePoints, DateTime from, DateTime to, TimeSpan step, DateTime origin,
        CancellationToken token)
    {
        Dictionary<DateTime, Bucket> powers = (await TotalsAsync(powerPoints, from, to, step, origin, token))
            .ToDictionary(row => row.At);
        Dictionary<DateTime, double> reactives = [];
        Dictionary<DateTime, double> factors = [];
        foreach (Bucket reactive in await TotalsAsync(reactivePoints, from, to, step, origin, token))
        {
            if (!powers.TryGetValue(reactive.At, out Bucket? power) || power.Points != reactive.Points)
            {
                continue;
            }

            reactives.Add(reactive.At, reactive.Value);
            double apparent = double.Hypot(power.Value, reactive.Value);
            if (apparent > 0)
            {
                factors.Add(reactive.At, Math.Abs(power.Value) / apparent);
            }
        }

        return (reactives, factors);
    }

    /// <summary>
    /// 各點位的存檔時間不同，區間內只有部分點位存檔時，其餘點位沿用區間前最後一筆正常讀值，避免總和忽然變低。
    /// 沿用的讀值距區間結束（或查詢終點）不得超過兩個儲存週期，否則視為已離線；最後一筆或區間內為斷線的點位不計入。
    /// </summary>
    private Task<List<Bucket>> TotalsAsync(Guid[] points, DateTime from, DateTime to, TimeSpan step, DateTime origin,
        CancellationToken token)
    {
        double defaultPeriod = HistorySampling.Default.Period.TotalSeconds;
        return database.Database.SqlQuery<Bucket>($"""
            WITH own AS (
                SELECT point_id, date_bin({step}, sampled_at, {origin}) AS bucket,
                    AVG(value) FILTER (WHERE quality = 'good') AS average
                FROM scada_point_samples
                WHERE point_id = ANY({points}) AND sampled_at >= {from} AND sampled_at <= {to}
                GROUP BY 1, 2
            ), limits AS (
                SELECT chosen.point_id, make_interval(secs => 5 + 2 * COALESCE(point.history_period_sec,
                    (SELECT period_sec FROM scada_meter_sampling_defaults LIMIT 1), {defaultPeriod})) AS longest
                FROM unnest({points}) AS chosen(point_id)
                LEFT JOIN scada_equipment_points AS point ON point.point_id = chosen.point_id
            ), carried AS (
                SELECT sample.value AS average, buckets.bucket
                FROM (SELECT DISTINCT bucket FROM own WHERE average IS NOT NULL) AS buckets
                CROSS JOIN limits
                CROSS JOIN LATERAL (
                    SELECT value, quality FROM scada_point_samples
                    WHERE point_id = limits.point_id AND sampled_at < buckets.bucket
                        AND sampled_at >= LEAST(buckets.bucket + {step}, {to}) - limits.longest
                    ORDER BY sampled_at DESC LIMIT 1
                ) AS sample
                WHERE sample.quality = 'good' AND NOT EXISTS (
                    SELECT 1 FROM own WHERE own.point_id = limits.point_id AND own.bucket = buckets.bucket)
            )
            SELECT bucket AS "At", SUM(average) AS "Value", COUNT(*)::int AS "Points"
            FROM (
                SELECT bucket, average FROM own WHERE average IS NOT NULL
                UNION ALL SELECT bucket, average FROM carried
            ) AS points
            GROUP BY bucket
            """).ToListAsync(token);
    }

    /// <summary>
    /// 累計讀值的區間用量：相鄰兩筆都正常且沒有倒退（換表、歸零）才計入，歸在後一筆所在區間；
    /// 起點前的最後一筆作為第一段的基準。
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

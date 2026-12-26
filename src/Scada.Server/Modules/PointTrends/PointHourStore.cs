using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Acquisition;

namespace Scada.Server.Modules.PointTrends;

/// <summary>一個時間區間的統計；At 為區間起點，Seconds 為有有效讀值的秒數。</summary>
internal sealed record TrendBucket(DateTime At, double Minimum, double Average, double Maximum, double Seconds)
{
    /// <summary>合併成一個區間，平均以持續時間加權；沒有資料時為 null。</summary>
    public static TrendBucket? Merge(DateTime at, IReadOnlyCollection<TrendBucket> parts)
    {
        if (parts.Count == 0)
        {
            return null;
        }

        double seconds = parts.Sum(part => part.Seconds);
        return new(at, parts.Min(part => part.Minimum), parts.Sum(part => part.Average * part.Seconds) / seconds,
            parts.Max(part => part.Maximum), seconds);
    }
}

/// <summary>由原始讀值計算區間統計，並保存每小時統計。</summary>
internal sealed class PointHourStore(ScadaDbContext database)
{
    private static readonly TimeSpan Hour = TimeSpan.FromHours(1);

    /// <summary>每次最多整理 30 天，避免一次讀取太多。</summary>
    private static readonly TimeSpan LongestPart = TimeSpan.FromDays(30);

    private static readonly TimeSpan Pause = TimeSpan.FromMilliseconds(100);

    /// <summary>
    /// 參數依序為點位、起點、終點、區間長度與對齊時間。每筆讀值持續到下一筆為止，但只在記錄時段內有效；
    /// 跨區間的部分切開計入各區間，平均以持續時間加權。
    /// </summary>
    private const string Buckets = """
        WITH samples AS (
            SELECT sampled_at, value, quality, lead(sampled_at) OVER (ORDER BY sampled_at) AS next_at
            FROM (
                (SELECT sampled_at, value, quality FROM scada_point_samples
                 WHERE point_id = {0} AND sampled_at < {1} AND NOT current_only ORDER BY sampled_at DESC LIMIT 1)
                UNION ALL
                (SELECT sampled_at, value, quality FROM scada_point_samples
                 WHERE point_id = {0} AND sampled_at >= {1} AND sampled_at < {2} AND NOT current_only)
            ) AS sample
        ), held AS (
            SELECT samples.value, GREATEST(samples.sampled_at, recording.started_at, {1}) AS start_at,
                LEAST(samples.next_at, recording.recorded_until, {2}) AS end_at
            FROM samples JOIN scada_point_recordings AS recording ON recording.point_id = {0}
                AND recording.recorded_until > samples.sampled_at AND recording.started_at < COALESCE(samples.next_at, {2})
            WHERE samples.quality = 'good'
        ), pieces AS (
            SELECT bucket, value,
                EXTRACT(EPOCH FROM LEAST(end_at, bucket + {3}) - GREATEST(start_at, bucket))::double precision AS seconds
            FROM held CROSS JOIN LATERAL generate_series(date_bin({3}, start_at, {4}), end_at, {3}) AS bucket
            WHERE start_at < end_at
        )
        SELECT bucket AS "At", MIN(value) AS "Minimum",
            LEAST(MAX(value), GREATEST(MIN(value), SUM(value * seconds) / SUM(seconds))) AS "Average",
            MAX(value) AS "Maximum", SUM(seconds) AS "Seconds"
        FROM pieces WHERE seconds > 0 GROUP BY bucket
        """;

    public Task<List<TrendBucket>> FromSamplesAsync(Guid point, DateTime from, DateTime to, TimeSpan step,
        CancellationToken token) =>
        database.Database.SqlQueryRaw<TrendBucket>(Buckets, point, from, to, step, from).ToListAsync(token);

    /// <summary>每小時統計；尚未整理的時段由原始讀值補上。</summary>
    public async Task<List<TrendBucket>> HoursAsync(Guid point, DateTime from, DateTime to, CancellationToken token)
    {
        // 最後一筆統計可能還沒算到整點，由那一小時起改讀原始讀值
        DateTime pending = await LastHourAsync(point, token) is { } last && last > from ? last : from;
        List<TrendBucket> hours = await database.Set<PointHour>().AsNoTracking()
            .Where(hour => hour.PointId == point && hour.HourAt >= from && hour.HourAt < to && hour.HourAt < pending)
            .Select(hour => new TrendBucket(hour.HourAt, hour.Minimum, hour.Average, hour.Maximum, hour.GoodSeconds))
            .ToListAsync(token);
        if (pending < to)
        {
            hours.AddRange(await FromSamplesAsync(point, pending, to, Hour, token));
        }

        return hours;
    }

    /// <summary>
    /// 整理到 <paramref name="to"/> 之前的完整小時；由最後一筆統計的那一小時重新計算，重複執行結果相同。
    /// 大量讀值分段整理並稍作停頓，不影響採集。
    /// </summary>
    public async Task SummarizeAsync(Guid point, DateTime to, CancellationToken token)
    {
        DateTime end = StartOfHour(to);
        DateTime? first = await LastHourAsync(point, token);
        if (first is null)
        {
            await new PointRecordingStore(database).AddPastAsync(point, token);
            first = await database.Set<PointRecording>().Where(item => item.PointId == point)
                .MinAsync(item => (DateTime?)item.StartedAt, token);
        }

        DateTime from = first is DateTime start ? StartOfHour(start) : end;
        while (from < end)
        {
            DateTime until = end - from > LongestPart ? from + LongestPart : end;
            int saved = await database.Database.ExecuteSqlRawAsync($$"""
                INSERT INTO scada_point_hours (point_id, hour_at, minimum, average, maximum, good_seconds)
                SELECT {0}, "At", "Minimum", "Average", "Maximum", LEAST("Seconds", 3600) FROM ({{Buckets}}) AS hours
                ON CONFLICT (point_id, hour_at) DO UPDATE SET minimum = excluded.minimum, average = excluded.average,
                    maximum = excluded.maximum, good_seconds = excluded.good_seconds
                """, [point, from, until, Hour, from], token);
            from = until;
            if (from < end && saved > 0)
            {
                await Task.Delay(Pause, token);
            }
        }
    }

    private Task<DateTime?> LastHourAsync(Guid point, CancellationToken token) =>
        database.Set<PointHour>().Where(hour => hour.PointId == point).MaxAsync(hour => (DateTime?)hour.HourAt, token);

    private static DateTime StartOfHour(DateTime at) => at.AddTicks(-(at.Ticks % TimeSpan.TicksPerHour));
}

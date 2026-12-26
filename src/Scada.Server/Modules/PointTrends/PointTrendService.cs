using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Acquisition;
using Scada.Server.Modules.EquipmentControl.Schedules;

namespace Scada.Server.Modules.PointTrends;

/// <summary>At 為區間起點（UTC）；沒有有效讀值的區間各值為 null。</summary>
internal sealed record PointTrendValue(DateTime At, double? Minimum, double? Average, double? Maximum);

/// <summary>
/// 一段期間的曲線；Minimum、Average、Maximum 為整段期間的統計，沒有資料時為 null。
/// RecordedFrom 為最早保存的讀值時間，從未記錄時為 null。
/// </summary>
internal sealed record PointTrend(DateTime From, DateTime To, double? Minimum, double? Average, double? Maximum,
    DateTime? RecordedFrom, IReadOnlyList<PointTrendValue> Points);

internal sealed class PointTrendService(ScadaDbContext database, PointHourStore hours, IConfiguration configuration,
    TimeProvider clock)
{
    private static readonly TimeSpan DayStep = TimeSpan.FromMinutes(5);

    public async Task<OperationResult> ReadAsync(Guid point, string period, DateOnly date, CancellationToken token)
    {
        if (TrendPeriod.Of(period, date, clock.GetUtcNow().UtcDateTime,
            ScheduleDefinitionRules.SiteTimeZone(configuration)) is not { } range)
        {
            return OperationResult.Invalid;
        }

        List<TrendBucket> found = period == "day"
            ? await hours.FromSamplesAsync(point, range.From, range.ReadTo, DayStep, token)
            : await hours.HoursAsync(point, range.From, range.ReadTo, token);
        ILookup<int, TrendBucket> byBucket = found.ToLookup(item => IndexOf(range.Buckets, item.At));
        DateTime? recordedFrom = await database.Set<PointSample>()
            .Where(sample => sample.PointId == point && !sample.CurrentOnly)
            .MinAsync(sample => (DateTime?)sample.SampledAt, token);
        PointTrendValue whole = Merge(range.From, found);
        return OperationResult.Completed(new PointTrend(range.From, range.To, whole.Minimum, whole.Average, whole.Maximum,
            recordedFrom, [.. range.Buckets.Select((at, index) => Merge(at, [.. byBucket[index]]))]));
    }

    private static PointTrendValue Merge(DateTime at, List<TrendBucket> parts) => parts.Count == 0
        ? new(at, null, null, null)
        : new(at, parts.Min(part => part.Minimum),
            parts.Sum(part => part.Average * part.Seconds) / parts.Sum(part => part.Seconds),
            parts.Max(part => part.Maximum));

    private static int IndexOf(IReadOnlyList<DateTime> buckets, DateTime at)
    {
        int index = ((DateTime[])buckets).AsSpan().BinarySearch(at);
        return index >= 0 ? index : ~index - 1;
    }
}

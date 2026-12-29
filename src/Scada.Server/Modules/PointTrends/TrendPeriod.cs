namespace Scada.Server.Modules.PointTrends;

/// <summary>以案場日期決定的一天、一個月或一年（UTC）；Buckets 為各時間間隔的起點，ReadTo 不超過現在。</summary>
internal sealed record TrendPeriod(DateTime From, DateTime To, DateTime ReadTo, IReadOnlyList<DateTime> Buckets)
{
    private const int FirstYear = 2000;

    /// <summary>period 為 day（5 分鐘）、month（1 小時）或 year（1 天）；未來的期間與未知的種類為 null。</summary>
    public static TrendPeriod? Of(string period, DateOnly date, DateTime now, TimeZoneInfo zone)
    {
        DateOnly first = period switch
        {
            "day" => date,
            "month" => new(date.Year, date.Month, 1),
            "year" => new(date.Year, 1, 1),
            _ => DateOnly.MaxValue
        };
        if (first.Year < FirstYear || first > DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeFromUtc(now, zone)))
        {
            return null;
        }

        DateOnly next = period switch
        {
            "day" => first.AddDays(1),
            "month" => first.AddMonths(1),
            _ => first.AddYears(1)
        };
        DateTime from = Start(first);
        DateTime to = Start(next);
        TimeSpan step = period == "day" ? TimeSpan.FromMinutes(5) : TimeSpan.FromHours(1);
        // 日光節約時間切換的日子不是 24 小時，年曲線的每一天以當地午夜為界
        DateTime[] buckets = period == "year"
            ? [.. Enumerable.Range(0, next.DayNumber - first.DayNumber).Select(day => Start(first.AddDays(day)))]
            : [.. Enumerable.Range(0, (int)((to - from) / step)).Select(index => from + (index * step))];
        return new(from, to, now < to ? now : to, buckets);

        DateTime Start(DateOnly day)
        {
            DateTime local = day.ToDateTime(TimeOnly.MinValue);
            return TimeZoneInfo.ConvertTimeToUtc(zone.IsInvalidTime(local) ? local.AddHours(1) : local, zone);
        }
    }
}

using System.Globalization;

namespace Scada.Server.Modules.Energy.Usage;

/// <summary>某一小時（UTC 起點）的用量。</summary>
internal readonly record struct HourUsage(DateTime At, double Value);

/// <summary>Days 為逐日用量，Hours 為一天 24 個時段各自的平均；沒有資料為 null。</summary>
internal sealed record UsageBreakdown(double? Total, double?[] Days, double?[] Hours);

/// <summary>一段案場當地日期，起訖日都包含；Start、End 為對應的 UTC 時刻，進行中的日子只到現在。</summary>
internal sealed record UsagePeriod(DateOnly From, DateOnly To, DateTime Start, DateTime End, TimeZoneInfo Zone)
{
    public const int MaxDays = 366;

    public int Days => To.DayNumber - From.DayNumber + 1;

    /// <summary>自訂日期有任一輸入時優先使用自訂區間，避免不完整輸入退回快捷期間。</summary>
    public static UsagePeriod? ForUsage(DateOnly? from, DateOnly? to, DateTime now, TimeZoneInfo zone) =>
        from is not null || to is not null ? Of(from, to, now, zone) : null;

    /// <summary>缺少日期、起訖顛倒、晚於今天或超過 366 天時為 null。</summary>
    public static UsagePeriod? Of(DateOnly? from, DateOnly? to, DateTime now, TimeZoneInfo zone)
    {
        DateOnly today = DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeFromUtc(now, zone));
        return from is DateOnly first && to is DateOnly last && first <= last && last <= today
            && last.DayNumber - first.DayNumber < MaxDays
            ? Create(first, last, now, zone) : null;
    }

    /// <summary>yyyy-MM 的整個月，本月只到現在；格式不符或尚未開始為 null。</summary>
    public static UsagePeriod? OfMonth(string month, DateTime now, TimeZoneInfo zone)
    {
        if (!DateOnly.TryParseExact(month + "-01", "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None,
            out DateOnly first))
        {
            return null;
        }

        UsagePeriod period = Create(first, first.AddMonths(1).AddDays(-1), now, zone);
        return period.Start <= now ? period : null;
    }

    public UsageBreakdown Summarize(IEnumerable<HourUsage> usages)
    {
        double?[] days = new double?[Days];
        (double Sum, int Count)[] hours = new (double, int)[24];
        foreach (IGrouping<DateTime, HourUsage> hour in usages.GroupBy(item => item.At))
        {
            DateTime local = TimeZoneInfo.ConvertTimeFromUtc(hour.Key, Zone);
            int day = DateOnly.FromDateTime(local).DayNumber - From.DayNumber;
            double value = hour.Sum(item => item.Value);
            days[day] = (days[day] ?? 0) + value;
            hours[local.Hour] = (hours[local.Hour].Sum + value, hours[local.Hour].Count + 1);
        }

        double[] known = [.. days.OfType<double>()];
        return new(known.Length == 0 ? null : known.Sum(), days,
            [.. hours.Select(item => item.Count == 0 ? (double?)null : item.Sum / item.Count)]);
    }

    private static UsagePeriod Create(DateOnly from, DateOnly to, DateTime now, TimeZoneInfo zone)
    {
        DateTime next = MeterPeriod.ToUtc(to.AddDays(1).ToDateTime(TimeOnly.MinValue), zone);
        // 次日零時的讀值屬於次日；資料庫時間精度為微秒
        DateTime end = next.AddMicroseconds(-1);
        return new(from, to, MeterPeriod.ToUtc(from.ToDateTime(TimeOnly.MinValue), zone), end < now ? end : now, zone);
    }
}

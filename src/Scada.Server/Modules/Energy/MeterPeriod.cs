namespace Scada.Server.Modules.Energy;

/// <summary>
/// 分析期間（UTC）：自案場當地時間對齊的起點到現在，Step 為每筆歷史的預設粒度。
/// </summary>
internal sealed record MeterPeriod(DateTime From, DateTime To, TimeSpan Step, TimeZoneInfo Zone)
{
    /// <summary>前一段相同長度；進行中的區間同樣只算到對應的時刻。</summary>
    public MeterPeriod Previous
    {
        get
        {
            TimeSpan span = Ranges.Single(item => item.Step == Step).Span;
            return this with { From = From - span, To = To - span };
        }
    }

    public MeterPeriod LastYear => this with { From = From.AddYears(-1), To = To.AddYears(-1) };

    private static readonly (string Range, TimeSpan Step, TimeSpan Span)[] Ranges =
    [
        ("day", TimeSpan.FromHours(1), TimeSpan.FromHours(24)),
        ("week", TimeSpan.FromHours(4), TimeSpan.FromDays(7)),
        ("month", TimeSpan.FromDays(1), TimeSpan.FromDays(30))
    ];

    /// <summary>range 為 day（24 小時）、week（7 天）或 month（30 天），最後一個區間是進行中的區間。</summary>
    public static MeterPeriod? Of(string? range, DateTime now, TimeZoneInfo zone)
    {
        (string Range, TimeSpan Step, TimeSpan Span) found = Ranges.FirstOrDefault(item => item.Range == range);
        if (found.Range is null)
        {
            return null;
        }

        DateTime local = TimeZoneInfo.ConvertTimeFromUtc(now, zone);
        DateTime current = local.Date + TimeSpan.FromTicks(local.TimeOfDay.Ticks / found.Step.Ticks * found.Step.Ticks);
        return new(ToUtc(current - found.Span + found.Step, zone), now, found.Step, zone);
    }

    /// <summary>案場當地本月 1 日零時。</summary>
    public static DateTime MonthStart(DateTime now, TimeZoneInfo zone)
    {
        DateTime local = TimeZoneInfo.ConvertTimeFromUtc(now, zone);
        return ToUtc(new DateTime(local.Year, local.Month, 1), zone);
    }

    /// <summary>案場當地時間轉 UTC；日光節約時間跳過的時刻往後順延一小時。</summary>
    public static DateTime ToUtc(DateTime local, TimeZoneInfo zone) =>
        TimeZoneInfo.ConvertTimeToUtc(zone.IsInvalidTime(local) ? local.AddHours(1) : local, zone);
}

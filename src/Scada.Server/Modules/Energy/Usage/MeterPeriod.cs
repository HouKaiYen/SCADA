namespace Scada.Server.Modules.Energy.Usage;

/// <summary>
/// 分析期間（UTC）：自案場當地時間對齊的起點到現在，Step 為每筆歷史的預設粒度。
/// </summary>
internal sealed record MeterPeriod(DateTime From, DateTime To, TimeSpan Step, TimeZoneInfo Zone)
{
    private static readonly (string Range, TimeSpan Step, TimeSpan Span)[] Ranges =
    [
        ("day", TimeSpan.FromHours(1), TimeSpan.FromHours(24)),
        ("week", TimeSpan.FromHours(4), TimeSpan.FromDays(7)),
        ("month", TimeSpan.FromDays(1), TimeSpan.FromDays(30))
    ];

    private static readonly int[] DaySteps = [10, 60, 300, 900, 3600];
    private static readonly int[] QuarterHourSteps = [10, 60, 300, 900];
    private static readonly int[] LongRangeSteps = [300, 900, 3600, 14400, 86400];

    /// <summary>將整個短範圍彙總成一個從 From 開始的區間。</summary>
    public bool WholeRange { get; init; }

    /// <summary>歷史趨勢依範圍選擇區間長度，並遵守顯示中點位最短的儲存週期。</summary>
    public static MeterPeriod? ForHistory(string range, DateTime now, TimeZoneInfo zone, int refreshSec, int? requestedStep)
    {
        (int SpanSec, int Automatic, int[] Options) setting = range switch
        {
            "15m" => (900, 10, QuarterHourSteps),
            "1h" => (3600, 60, DaySteps),
            "6h" => (21600, 300, DaySteps),
            "day" => (0, 300, DaySteps),
            "week" => (0, 3600, LongRangeSteps),
            "month" => (0, 14400, LongRangeSteps),
            _ => (0, 0, [])
        };
        if (setting.Automatic == 0 || (requestedStep is int requested && !setting.Options.Contains(requested)))
        {
            return null;
        }

        int fallback = setting.SpanSec > 0 ? setting.SpanSec : 86400;
        int seconds = requestedStep is int step && step >= refreshSec
            ? step
            : setting.Options.FirstOrDefault(option => option >= Math.Max(setting.Automatic, refreshSec), fallback);
        if (setting.SpanSec == 0)
        {
            return Of(range, now, zone, TimeSpan.FromSeconds(seconds));
        }

        // 捨去毫秒以下，讓回應、資料庫區間起點與瀏覽器時間一致。
        DateTime end = new(now.Ticks - now.Ticks % TimeSpan.TicksPerMillisecond, DateTimeKind.Utc);
        return new(end.AddSeconds(-setting.SpanSec), end, TimeSpan.FromSeconds(seconds), zone)
        {
            WholeRange = seconds == setting.SpanSec
        };
    }

    /// <summary>
    /// range 為 day（24 小時）、week（7 天）或 month（30 天），最後一個區間是進行中的區間。
    /// 指定 stepOverride 時用於歷史趨勢分段，其他分析沿用預設間隔。
    /// </summary>
    public static MeterPeriod? Of(string? range, DateTime now, TimeZoneInfo zone, TimeSpan? stepOverride = null)
    {
        (string Range, TimeSpan Step, TimeSpan Span) found = Ranges.FirstOrDefault(item => item.Range == range);
        if (found.Range is null)
        {
            return null;
        }

        TimeSpan step = stepOverride ?? found.Step;
        DateTime local = TimeZoneInfo.ConvertTimeFromUtc(now, zone);
        DateTime current = local.Date + TimeSpan.FromTicks(local.TimeOfDay.Ticks / step.Ticks * step.Ticks);
        return new(ToUtc(current - found.Span + step, zone), now, step, zone);
    }

    /// <summary>案場當地時間轉 UTC；日光節約時間跳過的時刻往後順延一小時。</summary>
    public static DateTime ToUtc(DateTime local, TimeZoneInfo zone) =>
        TimeZoneInfo.ConvertTimeToUtc(zone.IsInvalidTime(local) ? local.AddHours(1) : local, zone);
}

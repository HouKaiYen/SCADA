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
    private static readonly int[] LongRangeSteps = [300, 900, 3600, 14400, 86400];

    /// <summary>歷史趨勢依範圍選擇區間長度，並遵守顯示中點位最短的儲存週期。</summary>
    public static MeterPeriod? ForHistory(string range, DateTime now, TimeZoneInfo zone, int refreshSec, int? requestedStep)
    {
        int automatic = range switch
        {
            "day" => 300,
            "week" => 3600,
            "month" => 14400,
            _ => 0
        };
        int[] options = range == "day" ? DaySteps : LongRangeSteps;
        if (automatic == 0 || (requestedStep is int requested && !options.Contains(requested)))
        {
            return null;
        }

        int seconds = requestedStep is int step && step >= refreshSec
            ? step
            : options.FirstOrDefault(option => option >= Math.Max(automatic, refreshSec), 86400);
        return Of(range, now, zone, TimeSpan.FromSeconds(seconds));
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

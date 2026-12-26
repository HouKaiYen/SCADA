using Scada.Server.Modules.PointTrends;

namespace Scada.Server.Modules.Reports;

/// <summary>報表的一天、一個月或一年；From、To 為案場日期（都包含），Start、End 為對應的 UTC 時刻，Until 不超過現在。</summary>
internal sealed record ReportPeriod(string Kind, DateOnly From, DateOnly To, DateTime Start, DateTime End, DateTime Until)
{
    /// <summary>期間尚未結束，數字還會變動。</summary>
    public bool Ongoing => Until < End;

    /// <summary>種類與期間的規則和數值曲線相同；未來的期間與未知的種類為 null。</summary>
    public static ReportPeriod? Of(string kind, DateOnly date, DateTime now, TimeZoneInfo zone)
    {
        if (TrendPeriod.Of(kind, date, now, zone) is not { } range)
        {
            return null;
        }

        DateOnly from = LocalDate(range.From);
        return new(kind, from, LocalDate(range.To).AddDays(-1), range.From, range.To, range.ReadTo);

        DateOnly LocalDate(DateTime at) => DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeFromUtc(at, zone));
    }
}

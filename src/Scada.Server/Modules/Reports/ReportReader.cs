using Scada.Server.Modules.Energy;
using Scada.Server.Hosting;
using Scada.Server.Modules.Alarms;
using Scada.Server.Modules.PointTrends;
using Scada.Server.Modules.Reliability;

namespace Scada.Server.Modules.Reports;

/// <summary>一個數值點位在期間內的統計；沒有資料時三個數值為 null。</summary>
internal sealed record ReportValue(Guid Id, string Name, string Unit, Guid EquipmentId, string EquipmentName,
    string SubsystemId, double? Minimum, double? Average, double? Maximum);

/// <summary>
/// 報表內容。Subsystems 為包含的子系統代碼，null 代表全部；沒有要求的項目，以及沒有權限的用電用水為 null。
/// AsOf 為期間尚未結束時的資料截至時間。
/// </summary>
internal sealed record ReportView(string Period, DateOnly From, DateOnly To, DateTime GeneratedAt, DateTime? AsOf,
    string[]? Subsystems, IReadOnlyList<UsageReport>? Usage, IReadOnlyList<ReportValue>? Values, AlarmSummary? Alarms,
    IReadOnlyList<EquipmentRuntime>? Equipment);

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

/// <summary>組合各模組的彙整結果；用量、警報與運轉時數的算法都在所屬模組，與各頁面相同。</summary>
internal sealed class ReportReader(MeterReportReader meters, RecordedPointReader recorded, PointHourStore hours,
    AlarmSummaryReader alarms, ReliabilityService reliability, IConfiguration configuration, TimeProvider clock)
{
    private static readonly string[] Sections = ["usage", "values", "alarms", "equipment"];

    /// <summary>include 為要納入的項目，空白代表全部；subsystems 為可查看的子系統，null 代表不受限。</summary>
    public async Task<OperationResult> ReadAsync(string kind, DateOnly date, string[] include, string[]? subsystems,
        CancellationToken token)
    {
        DateTime now = clock.GetUtcNow().UtcDateTime;
        if (include.Except(Sections).Any()
            || ReportPeriod.Of(kind, date, now, SiteTimeZone.From(configuration)) is not { } period)
        {
            return OperationResult.Invalid;
        }

        return OperationResult.Completed(new ReportView(kind, period.From, period.To, now, period.Ongoing ? now : null,
            subsystems,
            Has("usage") && subsystems?.Contains(MeterCatalog.Subsystem) != false
                ? await meters.ReadAsync(kind, period.From, period.To, token) : null,
            Has("values") ? await ValuesAsync(period, subsystems, token) : null,
            Has("alarms") ? await alarms.SummaryAsync(period.Start, period.End, subsystems, token) : null,
            Has("equipment") ? await reliability.RuntimesAsync(period.Start, period.Until, subsystems, token) : null));

        bool Has(string section) => include.Length == 0 || include.Contains(section);
    }

    /// <summary>記錄中的數值；水電表另列在用電用水。已停止記錄但期間內有資料的也列出。</summary>
    private async Task<IReadOnlyList<ReportValue>> ValuesAsync(ReportPeriod period, string[]? subsystems,
        CancellationToken token)
    {
        List<ReportValue> values = [];
        foreach (RecordedPoint point in (await recorded.ListAsync(subsystems, token))
            .Where(point => point.SubsystemId != MeterCatalog.Subsystem))
        {
            TrendBucket? total = TrendBucket.Merge(period.Start,
                await hours.HoursAsync(point.Id, period.Start, period.Until, token));
            if (total is not null || point.Recording)
            {
                values.Add(new(point.Id, point.Name, point.Unit, point.EquipmentId, point.EquipmentName, point.SubsystemId,
                    total?.Minimum, total?.Average, total?.Maximum));
            }
        }

        return values;
    }
}

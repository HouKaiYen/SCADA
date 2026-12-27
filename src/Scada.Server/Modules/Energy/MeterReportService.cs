using Scada.Server.Modules.Energy.Usage;
using Scada.Server.Modules.Energy.Meters;
using Scada.Server.Modules.Energy.Tariffs;

namespace Scada.Server.Modules.Energy;

/// <summary>一個表的期間用量；沒有讀值時 Usage 為 null。Partial 表示開始一天後才有讀值，用量不完整。Peak 只有電表有。</summary>
internal sealed record MeterReport(Guid Id, string Name, double? Usage, bool Partial, MaxDemand? Peak);

/// <summary>
/// 一種表的用量。Total 為總表，與能源管理頁相同，沒有設定時為 null；Meters 為各實體表。
/// Details 為總表的明細：日報 24 小時、月報逐日、年報 12 個月，沒有資料或尚未到的為 null。
/// </summary>
internal sealed record UsageReport(string Kind, MeterReport? Total, IReadOnlyList<MeterReport> Meters,
    IReadOnlyList<double?> Details);

/// <summary>報表的用電用水；用量、需量與總表的算法都與能源管理頁相同。</summary>
internal sealed class MeterReportService(MeterUsageService usages, TariffBilling billing)
{
    /// <summary>period 為 day、month 或 year；from、to 為整個期間的案場日期，尚未到的日子不計。</summary>
    public async Task<IReadOnlyList<UsageReport>> ReadAsync(string period, DateOnly from, DateOnly to, CancellationToken token)
    {
        List<UsageReport> reports = [];
        foreach (string kind in new[] { MeterCatalog.Electric, MeterCatalog.Water })
        {
            reports.Add(await ReadKindAsync(kind, period, from, to, token));
        }

        return reports;
    }

    private async Task<UsageReport> ReadKindAsync(string kind, string period, DateOnly from, DateOnly to, CancellationToken token)
    {
        List<MeterSubject> subjects = await billing.SubjectsAsync(kind, token);
        Guid? total = (await billing.ResolveAsync(kind, token))?.Id;
        Dictionary<Guid, MeterPeriodUsageItem> found = (await usages.PeriodAsync(kind, from, to, subjects, token))
            .ToDictionary(item => item.Id);
        List<(MeterReport Report, bool Virtual)> reports = [];
        foreach (MeterSubject subject in subjects.Where(item => !item.Virtual || item.Id == total))
        {
            MeterPeriodUsageItem item = found[subject.Id];
            reports.Add((new(item.Id, item.Name, item.Total, item.Partial,
                kind == MeterCatalog.Electric ? await usages.PeakAsync(subject, from, to, token) : null), subject.Virtual));
        }

        return new(kind, reports.Find(item => item.Report.Id == total).Report,
            [.. reports.Where(item => !item.Virtual).Select(item => item.Report)],
            total is { } id ? Details(period, from, to, found[id]) : []);
    }

    private static double?[] Details(string period, DateOnly from, DateOnly to, MeterPeriodUsageItem item)
    {
        if (period == "day")
        {
            return item.Hours;
        }

        double?[] days = new double?[to.DayNumber - from.DayNumber + 1];
        item.Days.CopyTo(days, 0);
        return period == "month" ? days
            : [.. days.Select((value, index) => (from.AddDays(index).Month, Value: value)).GroupBy(day => day.Month)
                .Select(month => month.Any(day => day.Value is not null) ? month.Sum(day => day.Value) : null)];
    }
}

using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.EquipmentControl.Schedules;

namespace Scada.Server.Modules.Energy;

/// <summary>
/// Live 為目前功率或瞬間流量；Usage、Previous、LastYear 為本期、上一期與去年同期用量。
/// 沒有資料為 null；LastYear 為 null 代表沒有去年資料。
/// </summary>
internal sealed record MeterUsageItem(Guid Id, string Name, bool Virtual, double? Live, double? Usage, double? Previous,
    double? LastYear);

internal sealed record MeterUsageView(DateTime From, DateTime To, MeterUsageItem[] Items);

/// <summary>MaxKw 為該小時內最高的 15 分鐘平均功率，沒有功率資料時為 null。</summary>
internal sealed record BillingHour(DateTime At, double? Usage, double? MaxKw);

/// <summary>本月最高的 15 分鐘平均功率（kW）與該段的開始時間。</summary>
internal sealed record MaxDemand(DateTime At, double Kw);

internal sealed record BillingUsageView(Guid? BillingId, string? Name, bool Virtual, DateTime From, DateTime To,
    BillingHour[] Hours, MaxDemand? MaxDemand);

internal sealed class MeterUsageService(ScadaDbContext database, MeterSampleStore samples, TariffBilling billing,
    IConfiguration configuration, TimeProvider clock)
{
    public async Task<OperationResult> ReadAsync(string? kind, string? range, Guid[] ids, CancellationToken token)
    {
        TimeZoneInfo zone = ScheduleDefinitionRules.SiteTimeZone(configuration);
        if (!MeterCatalog.IsKind(kind) || MeterPeriod.Of(range, clock.GetUtcNow().UtcDateTime, zone) is not { } period)
        {
            return OperationResult.Invalid;
        }

        List<MeterSubject> subjects = [.. (await billing.SubjectsAsync(kind!, token))
            .Where(item => ids.Length == 0 || ids.Contains(item.Id))];
        (string rate, string counter) = MeterCatalog.MainItems(kind!);
        Guid[] equipment = [.. subjects.SelectMany(item => item.Members).Distinct()];
        List<MeterPointItem> points = await database.Set<MeterPointItem>().AsNoTracking()
            .Where(item => equipment.Contains(item.EquipmentId) && (item.Item == rate || item.Item == counter))
            .ToListAsync(token);
        Dictionary<Guid, double> live = await samples.LatestAsync(
            [.. points.Where(item => item.Item == rate).Select(item => item.PointId)], token);
        HashSet<Guid> yearOld = await samples.RecordedByAsync(
            [.. points.Where(item => item.Item == counter).Select(item => item.PointId)], period.LastYear.From, token);

        List<MeterUsageItem> items = [];
        foreach (MeterSubject subject in subjects)
        {
            ILookup<string, Guid> own = points.Where(item => subject.Members.Contains(item.EquipmentId))
                .ToLookup(item => item.Item, item => item.PointId);
            Guid[] counters = [.. own[counter]];
            double[] rates = [.. own[rate].Where(live.ContainsKey).Select(point => live[point])];
            items.Add(new MeterUsageItem(subject.Id, subject.Name, subject.Virtual,
                rates.Length == 0 ? null : rates.Sum(),
                await TotalAsync(counters, period, token),
                await TotalAsync(counters, period.Previous, token),
                // 任一成員上線未滿一年時不能與去年比較
                counters.All(yearOld.Contains) ? await TotalAsync(counters, period.LastYear, token) : null));
        }

        return OperationResult.Completed(new MeterUsageView(period.From, period.To, [.. items]));
    }

    /// <summary>計費表本月至今的逐時用量與最高需量。</summary>
    public async Task<OperationResult> BillingAsync(string kind, CancellationToken token)
    {
        if (!MeterCatalog.IsKind(kind))
        {
            return OperationResult.Invalid;
        }

        DateTime now = clock.GetUtcNow().UtcDateTime;
        DateTime from = MeterPeriod.MonthStart(now, ScheduleDefinitionRules.SiteTimeZone(configuration));
        MeterSubject? subject = await billing.ResolveAsync(kind, token);
        if (subject is null)
        {
            return OperationResult.Completed(new BillingUsageView(null, null, false, from, now, [], null));
        }

        string counter = MeterCatalog.MainItems(kind).Counter;
        Guid[] points = await database.Set<MeterPointItem>()
            .Where(item => subject.Members.Contains(item.EquipmentId) && item.Item == counter)
            .Select(item => item.PointId).ToArrayAsync(token);
        TimeSpan hour = TimeSpan.FromHours(1);
        Dictionary<DateTime, double> usage = await samples.IncreasesAsync(points, from, now, hour, from, token);
        Dictionary<DateTime, double> demands = kind == MeterCatalog.Electric
            ? await DemandsAsync(subject, from, now, token) : [];
        Dictionary<DateTime, double> hourly = demands
            .GroupBy(item => from + hour * ((item.Key - from).Ticks / hour.Ticks))
            .ToDictionary(group => group.Key, group => group.Max(item => item.Value));
        int count = (int)((now - from).Ticks / hour.Ticks) + 1;
        return OperationResult.Completed(new BillingUsageView(subject.Id, subject.Name, subject.Virtual, from, now,
            [.. Enumerable.Range(0, count).Select(index => from + hour * index)
                .Select(at => new BillingHour(at, usage.TryGetValue(at, out double value) ? value : null,
                    hourly.TryGetValue(at, out double kw) ? kw : null))],
            demands.OrderByDescending(item => item.Value).ThenBy(item => item.Key)
                .Select(item => new MaxDemand(item.Key, item.Value)).FirstOrDefault()));
    }

    /// <summary>台電以每 15 分鐘的平均功率計算需量；各成員相加。</summary>
    private async Task<Dictionary<DateTime, double>> DemandsAsync(MeterSubject subject, DateTime from, DateTime to,
        CancellationToken token)
    {
        string power = MeterCatalog.MainItems(MeterCatalog.Electric).Rate;
        Guid[] points = await database.Set<MeterPointItem>()
            .Where(item => subject.Members.Contains(item.EquipmentId) && item.Item == power)
            .Select(item => item.PointId).ToArrayAsync(token);
        return await samples.AveragesAsync(points, from, to, TimeSpan.FromMinutes(15), from, token);
    }

    private async Task<double?> TotalAsync(Guid[] counters, MeterPeriod period, CancellationToken token)
    {
        if (counters.Length == 0)
        {
            return null;
        }

        Dictionary<DateTime, double> buckets = await samples.IncreasesAsync(counters, period.From, period.To, period.Step,
            period.From, token);
        return buckets.Count == 0 ? null : buckets.Values.Sum();
    }
}

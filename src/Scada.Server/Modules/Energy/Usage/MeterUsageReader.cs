using Scada.Server.Hosting;
using System.Globalization;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;

namespace Scada.Server.Modules.Energy.Usage;

/// <summary>Live 為目前功率或瞬間流量；Usage 為期間用量。沒有資料為 null。</summary>
internal sealed record MeterUsageItem(Guid Id, string Name, bool Virtual, double? Live, double? Usage);

internal sealed record MeterUsageView(DateTime From, DateTime To, MeterUsageItem[] Items);

/// <summary>Partial 表示有成員在開始一天後才有讀值，這一段的用量不完整。</summary>
internal sealed record MeterPeriodUsageItem(Guid Id, string Name, bool Virtual, double? Total, bool Partial,
    double?[] Days, double?[] Hours);

internal sealed record MeterPeriodUsageView(DateOnly From, DateOnly To, MeterPeriodUsageItem[] Items);

/// <summary>MaxKw 為該小時內最高的 15 分鐘平均功率，沒有功率資料時為 null。</summary>
internal sealed record BillingHour(DateTime At, double? Usage, double? MaxKw);

/// <summary>本月最高的 15 分鐘平均功率（kW）與該段的開始時間。</summary>
internal sealed record MaxDemand(DateTime At, double Kw);

internal sealed record BillingUsageView(Guid? BillingId, string? Name, bool Virtual, DateTime From, DateTime To,
    BillingHour[] Hours, MaxDemand? MaxDemand);

internal sealed class MeterUsageReader(ScadaDbContext database, MeterSampleReader samples, MeterSubjectReader meterSubjects,
    IConfiguration configuration, TimeProvider clock)
{
    public async Task<OperationResult> ReadAsync(string? kind, string? range, DateOnly? from, DateOnly? to,
        Guid[] ids, CancellationToken token)
    {
        TimeZoneInfo zone = SiteTimeZone.From(configuration);
        DateTime now = clock.GetUtcNow().UtcDateTime;
        UsagePeriod? custom = UsagePeriod.ForUsage(from, to, now, zone);
        if (!MeterCatalog.IsKind(kind) || ((from is not null || to is not null) && custom is null))
        {
            return OperationResult.Invalid;
        }
        MeterPeriod? period = custom is not null
            ? new(custom.Start, custom.End, TimeSpan.FromDays(1), zone)
            : MeterPeriod.Of(range, now, zone);
        if (period is null)
        {
            return OperationResult.Invalid;
        }

        List<MeterSubject> subjects = [.. (await meterSubjects.ListAsync(kind!, token))
            .Where(item => ids.Length == 0 || ids.Contains(item.Id))];
        (string rate, string counter) = MeterCatalog.MainItems(kind!);
        Guid[] equipment = [.. subjects.SelectMany(item => item.Members).Distinct()];
        List<MeterPointItem> points = await database.Set<MeterPointItem>().AsNoTracking()
            .Where(item => equipment.Contains(item.EquipmentId) && (item.Item == rate || item.Item == counter))
            .ToListAsync(token);
        Dictionary<Guid, double> live = await samples.LatestAsync(
            [.. points.Where(item => item.Item == rate).Select(item => item.PointId)], token);

        List<MeterUsageItem> items = [];
        foreach (MeterSubject subject in subjects)
        {
            ILookup<string, Guid> own = points.Where(item => subject.Members.Contains(item.EquipmentId))
                .ToLookup(item => item.Item, item => item.PointId);
            Guid[] counters = [.. own[counter]];
            double[] rates = [.. own[rate].Where(live.ContainsKey).Select(point => live[point])];
            items.Add(new MeterUsageItem(subject.Id, subject.Name, subject.Virtual,
                rates.Length == 0 ? null : rates.Sum(),
                await TotalAsync(counters, period, token)));
        }

        return OperationResult.Completed(new MeterUsageView(period.From, period.To, [.. items]));
    }

    /// <summary>指定日期區間內各表的合計、逐日與各時段平均用量。</summary>
    public async Task<OperationResult> ReadPeriodAsync(string? kind, DateOnly? from, DateOnly? to, Guid[] ids,
        CancellationToken token)
    {
        if (!MeterCatalog.IsKind(kind) || UsagePeriod.Of(from, to, clock.GetUtcNow().UtcDateTime,
            SiteTimeZone.From(configuration)) is not { } period)
        {
            return OperationResult.Invalid;
        }

        return OperationResult.Completed(new MeterPeriodUsageView(period.From, period.To, await PeriodAsync(kind!, period,
            [.. (await meterSubjects.ListAsync(kind!, token)).Where(item => ids.Length == 0 || ids.Contains(item.Id))], token)));
    }

    /// <summary>指定的表在一段案場日期內的用量；尚未到的日子不計，整段都未到時為空。</summary>
    public async Task<MeterPeriodUsageItem[]> PeriodAsync(string kind, DateOnly from, DateOnly to,
        IReadOnlyList<MeterSubject> subjects, CancellationToken token) =>
        Elapsed(from, to) is { } period ? await PeriodAsync(kind, period, subjects, token) : [];

    /// <summary>電表在一段案場日期內的最高需量，沒有功率資料時為 null。</summary>
    public async Task<MaxDemand?> PeakAsync(MeterSubject subject, DateOnly from, DateOnly to, CancellationToken token) =>
        Elapsed(from, to) is { } period
            ? Highest(await DemandsAsync(subject, period.Start, period.End, token)) : null;

    private UsagePeriod? Elapsed(DateOnly from, DateOnly to)
    {
        DateTime now = clock.GetUtcNow().UtcDateTime;
        TimeZoneInfo zone = SiteTimeZone.From(configuration);
        DateOnly today = DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeFromUtc(now, zone));
        return UsagePeriod.Of(from, to < today ? to : today, now, zone);
    }

    private static MaxDemand? Highest(Dictionary<DateTime, double> demands) =>
        demands.OrderByDescending(item => item.Value).ThenBy(item => item.Key)
            .Select(item => new MaxDemand(item.Key, item.Value)).FirstOrDefault();

    private async Task<MeterPeriodUsageItem[]> PeriodAsync(string kind, UsagePeriod period,
        IReadOnlyList<MeterSubject> subjects, CancellationToken token)
    {
        string counter = MeterCatalog.MainItems(kind).Counter;
        Guid[] equipment = [.. subjects.SelectMany(item => item.Members).Distinct()];
        List<MeterPointItem> counters = await database.Set<MeterPointItem>().AsNoTracking()
            .Where(item => equipment.Contains(item.EquipmentId) && item.Item == counter).ToListAsync(token);
        Guid[] points = [.. counters.Select(item => item.PointId)];
        ILookup<Guid, HourUsage> usages = await samples.PointIncreasesAsync(points, period.Start, period.End,
            TimeSpan.FromHours(1), period.Start, token);
        HashSet<Guid> recorded = await samples.RecordedByAsync(points, period.Start.AddDays(1), token);
        return [.. subjects.Select(subject =>
        {
            Guid[] own = [.. counters.Where(item => subject.Members.Contains(item.EquipmentId)).Select(item => item.PointId)];
            UsageBreakdown usage = period.Summarize(own.SelectMany(point => usages[point]));
            return new MeterPeriodUsageItem(subject.Id, subject.Name, subject.Virtual, usage.Total,
                !own.All(recorded.Contains), usage.Days, usage.Hours);
        })];
    }

    /// <summary>計費表或指定的表在某月份（yyyy-MM，預設本月至今）的逐時用量與最高需量。</summary>
    public async Task<OperationResult> BillingAsync(string kind, string? month, Guid? meterId, CancellationToken token)
    {
        TimeZoneInfo zone = SiteTimeZone.From(configuration);
        DateTime now = clock.GetUtcNow().UtcDateTime;
        month ??= TimeZoneInfo.ConvertTimeFromUtc(now, zone).ToString("yyyy-MM", CultureInfo.InvariantCulture);
        if (!MeterCatalog.IsKind(kind) || UsagePeriod.OfMonth(month, now, zone) is not { Start: DateTime from, End: DateTime to })
        {
            return OperationResult.Invalid;
        }

        MeterSubject? subject = meterId is Guid chosen
            ? (await meterSubjects.ListAsync(kind, token)).SingleOrDefault(item => item.Id == chosen)
            : await meterSubjects.BillingAsync(kind, token);
        if (subject is null && meterId is not null)
        {
            return OperationResult.Missing;
        }

        if (subject is null)
        {
            return OperationResult.Completed(new BillingUsageView(null, null, false, from, to, [], null));
        }

        string counter = MeterCatalog.MainItems(kind).Counter;
        Guid[] points = await database.Set<MeterPointItem>()
            .Where(item => subject.Members.Contains(item.EquipmentId) && item.Item == counter)
            .Select(item => item.PointId).ToArrayAsync(token);
        TimeSpan hour = TimeSpan.FromHours(1);
        Dictionary<DateTime, double> usage = await samples.IncreasesAsync(points, from, to, hour, from, token);
        Dictionary<DateTime, double> demands = kind == MeterCatalog.Electric
            ? await DemandsAsync(subject, from, to, token) : [];
        Dictionary<DateTime, double> hourly = demands
            .GroupBy(item => from + hour * ((item.Key - from).Ticks / hour.Ticks))
            .ToDictionary(group => group.Key, group => group.Max(item => item.Value));
        int count = (int)((to - from).Ticks / hour.Ticks) + 1;
        return OperationResult.Completed(new BillingUsageView(subject.Id, subject.Name, subject.Virtual, from, to,
            [.. Enumerable.Range(0, count).Select(index => from + hour * index)
                .Select(at => new BillingHour(at, usage.TryGetValue(at, out double value) ? value : null,
                    hourly.TryGetValue(at, out double kw) ? kw : null))],
            Highest(demands)));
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

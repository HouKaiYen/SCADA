using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Hosting;
using Scada.Server.Modules.Equipment;
using Scada.Server.Modules.Points;

namespace Scada.Server.Modules.Energy.Usage;

/// <summary>指定預設 Range 與選填的 Step，或 From、To 與必填的 Step（秒）。</summary>
internal sealed record MeterHistoryQuery(string? Range, DateTimeOffset? From, DateTimeOffset? To, int? Step,
    string[] Measures);

/// <summary>At 為區間起點（UTC）；沒有資料的區間 Value 為 null。</summary>
internal sealed record MeterHistoryPoint(DateTime At, double? Value);

internal sealed record MeterHistorySeries(string Measure, string Unit, MeterHistoryPoint[] Points);

/// <summary>RefreshSec 是查詢量測點位中最短的儲存週期（秒），畫面依此重新讀取。</summary>
internal sealed record MeterHistoryView(DateTime From, DateTime To, int Step, int RefreshSec, MeterHistorySeries[] Series);

internal sealed class MeterHistoryReader(ScadaDbContext database, MeterSampleReader samples, MeterSubjectReader meterSubjects,
    IConfiguration configuration, TimeProvider clock)
{
    private const int MaximumBuckets = 2000;
    private const int MinimumStep = 5;
    private static readonly TimeSpan LongestRange = TimeSpan.FromDays(400);

    public async Task<OperationResult> ReadAsync(Guid id, bool virtualMeter, MeterHistoryQuery query,
        CancellationToken token)
    {
        string? kind = virtualMeter
            ? MeterCatalog.Electric
            : (await MeterListReader.ReadAsync(database, token)).SingleOrDefault(item => item.EquipmentId == id)?.Kind;
        MeterSubject? subject = kind is null
            ? null
            : (await meterSubjects.ListAsync(kind, token)).SingleOrDefault(item => item.Id == id && item.Virtual == virtualMeter);
        if (subject is null)
        {
            return OperationResult.Missing;
        }

        string rate = MeterCatalog.MainItems(kind!).Rate;
        string[] allowed = virtualMeter ? MeterCatalog.VirtualItems : MeterCatalog.Items(kind!);
        string[] measures = query.Measures.Length == 0 ? [rate] : [.. query.Measures.Distinct()];
        if (!measures.All(allowed.Contains))
        {
            return OperationResult.Invalid;
        }

        TimeZoneInfo zone = SiteTimeZone.From(configuration);
        Dictionary<string, Guid[]> points = await PointsAsync(subject.Members, token);
        int refreshSec = await RefreshSecAsync(
            [.. measures.SelectMany(Sources).Distinct().SelectMany(source => points.GetValueOrDefault(source, []))], token);
        DateTime from;
        DateTime to;
        TimeSpan step;
        bool wholeRange = false;
        if (query.Range is not null)
        {
            if (MeterPeriod.ForHistory(query.Range, clock.GetUtcNow().UtcDateTime, zone,
                refreshSec, query.Step) is not { } period)
            {
                return OperationResult.Invalid;
            }

            (from, to, step) = (period.From, period.To, period.Step);
            wholeRange = period.WholeRange;
        }
        else if (query is { From: { } start, To: { } end, Step: int seconds } && seconds >= MinimumStep
            && start < end && end - start <= LongestRange)
        {
            (from, to, step) = (start.UtcDateTime, end.UtcDateTime, TimeSpan.FromSeconds(seconds));
        }
        else
        {
            return OperationResult.Invalid;
        }

        // 整段彙總從查詢起點開始，其餘區間對齊案場當地零時。
        DateTime origin = wholeRange ? from : MeterPeriod.ToUtc(TimeZoneInfo.ConvertTimeFromUtc(from, zone).Date, zone);
        DateTime first = origin + TimeSpan.FromTicks((from - origin).Ticks / step.Ticks * step.Ticks);
        long count = query.Range is null || wholeRange
            ? (to - first + step - TimeSpan.FromTicks(1)).Ticks / step.Ticks
            : (to - first).Ticks / step.Ticks + 1;
        if (query.Range is null && count > MaximumBuckets)
        {
            return OperationResult.Invalid;
        }

        DateTime[] buckets = [.. Enumerable.Range(0, (int)count).Select(index => first + step * index)];
        List<MeterHistorySeries> series = [];
        (Dictionary<DateTime, double> Reactive, Dictionary<DateTime, double> Factor) computed = measures.Any(IsComputed)
            ? await samples.ReactiveAsync(points.GetValueOrDefault(MeterCatalog.Power, []),
                points.GetValueOrDefault(MeterCatalog.ReactivePower, []), from, to, step, origin, token)
            : ([], []);
        foreach (string measure in measures)
        {
            Guid[] own = points.GetValueOrDefault(measure, []);
            Dictionary<DateTime, double> values = IsComputed(measure)
                ? measure == MeterCatalog.PowerFactor ? computed.Factor : computed.Reactive
                : own.Length == 0
                    ? []
                    : MeterCatalog.IsCounter(measure)
                        ? await samples.IncreasesAsync(own, from, to, step, origin, token)
                        : await samples.AveragesAsync(own, from, to, step, origin, token);
            series.Add(new(measure, MeterCatalog.Unit(measure),
                [.. buckets.Select(at => new MeterHistoryPoint(at,
                    values.TryGetValue(at, out double value) ? value : null))]));
        }

        return OperationResult.Completed(
            new MeterHistoryView(from, to, (int)step.TotalSeconds, refreshSec, [.. series]));

        // 虛擬電表的虛功率與功率因數要對照各成員的功率，不能直接取用點位
        bool IsComputed(string measure) =>
            virtualMeter && measure is (MeterCatalog.ReactivePower or MeterCatalog.PowerFactor);

        string[] Sources(string measure) =>
            IsComputed(measure) ? [MeterCatalog.Power, MeterCatalog.ReactivePower] : [measure];
    }

    /// <summary>點位自訂週期優先，否則採案場預設；沒有綁定點位時即為案場預設。</summary>
    private async Task<int> RefreshSecAsync(Guid[] points, CancellationToken token)
    {
        int site = await database.Set<MeterSamplingDefaults>().Select(item => (int?)item.PeriodSec).SingleOrDefaultAsync(token)
            ?? (int)HistorySampling.Default.Period.TotalSeconds;
        List<int?> periods = await database.Set<EquipmentPoint>().Where(item => points.Contains(item.PointId))
            .Select(item => item.HistoryPeriodSec).ToListAsync(token);
        return periods.Count == 0 ? site : periods.Min(period => period ?? site);
    }

    private async Task<Dictionary<string, Guid[]>> PointsAsync(Guid[] equipment, CancellationToken token)
    {
        return (await database.Set<MeterPointItem>().AsNoTracking()
                .Where(item => equipment.Contains(item.EquipmentId)).ToListAsync(token))
            .GroupBy(item => item.Item)
            .ToDictionary(group => group.Key, group => group.Select(item => item.PointId).ToArray());
    }
}

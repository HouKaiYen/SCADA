using Scada.Server.Modules.Energy.Meters;
using Scada.Server.Modules.Energy.Tariffs;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.EquipmentControl.Schedules;

namespace Scada.Server.Modules.Energy.Usage;

/// <summary>指定 Range（day、week、month），或 From、To 與 Step（秒）。</summary>
internal sealed record MeterHistoryQuery(string? Range, DateTimeOffset? From, DateTimeOffset? To, int? Step,
    string[] Measures);

/// <summary>At 為區間起點（UTC）；沒有資料的區間 Value 為 null。</summary>
internal sealed record MeterHistoryPoint(DateTime At, double? Value);

internal sealed record MeterHistorySeries(string Measure, string Unit, MeterHistoryPoint[] Points);

internal sealed record MeterHistoryView(DateTime From, DateTime To, int Step, MeterHistorySeries[] Series);

internal sealed class MeterHistoryService(ScadaDbContext database, MeterSampleStore samples, TariffBilling billing,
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
            : (await MeterDirectory.ReadAsync(database, token)).SingleOrDefault(item => item.EquipmentId == id)?.Kind;
        MeterSubject? subject = kind is null
            ? null
            : (await billing.SubjectsAsync(kind, token)).SingleOrDefault(item => item.Id == id && item.Virtual == virtualMeter);
        if (subject is null)
        {
            return OperationResult.Missing;
        }

        (string rate, string counter) = MeterCatalog.MainItems(kind!);
        // 虛擬電表只有能相加的功率與用電量
        string[] allowed = virtualMeter ? [rate, counter] : MeterCatalog.Items(kind!);
        string[] measures = query.Measures.Length == 0 ? [rate] : [.. query.Measures.Distinct()];
        if (!measures.All(allowed.Contains))
        {
            return OperationResult.Invalid;
        }

        TimeZoneInfo zone = ScheduleDefinitionRules.SiteTimeZone(configuration);
        DateTime from;
        DateTime to;
        TimeSpan step;
        if (query.Range is not null)
        {
            if (MeterPeriod.Of(query.Range, clock.GetUtcNow().UtcDateTime, zone) is not { } period)
            {
                return OperationResult.Invalid;
            }

            (from, to, step) = (period.From, period.To, period.Step);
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

        // 區間對齊案場當地零時
        DateTime origin = MeterPeriod.ToUtc(TimeZoneInfo.ConvertTimeFromUtc(from, zone).Date, zone);
        DateTime first = origin + TimeSpan.FromTicks((from - origin).Ticks / step.Ticks * step.Ticks);
        long count = (to - first + step - TimeSpan.FromTicks(1)).Ticks / step.Ticks;
        if (count > MaximumBuckets)
        {
            return OperationResult.Invalid;
        }

        DateTime[] buckets = [.. Enumerable.Range(0, (int)count).Select(index => first + step * index)];
        Dictionary<string, Guid[]> points = await PointsAsync(subject.Members, token);
        List<MeterHistorySeries> series = [];
        foreach (string measure in measures)
        {
            Guid[] own = points.GetValueOrDefault(measure, []);
            Dictionary<DateTime, double> values = own.Length == 0
                ? []
                : MeterCatalog.IsCounter(measure)
                    ? await samples.IncreasesAsync(own, from, to, step, origin, token)
                    : await samples.AveragesAsync(own, from, to, step, origin, token);
            series.Add(new(measure, MeterCatalog.Unit(measure), [.. buckets.Select(at =>
                new MeterHistoryPoint(at, values.TryGetValue(at, out double value) ? value : null))]));
        }

        return OperationResult.Completed(new MeterHistoryView(from, to, (int)step.TotalSeconds, [.. series]));
    }

    private async Task<Dictionary<string, Guid[]>> PointsAsync(Guid[] equipment, CancellationToken token)
    {
        return (await database.Set<MeterPointItem>().AsNoTracking()
                .Where(item => equipment.Contains(item.EquipmentId)).ToListAsync(token))
            .GroupBy(item => item.Item)
            .ToDictionary(group => group.Key, group => group.Select(item => item.PointId).ToArray());
    }
}

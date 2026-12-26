using Microsoft.EntityFrameworkCore;
using Npgsql;
using Scada.Server.Database;
using Scada.Server.Modules.Acquisition;
using Scada.Server.Modules.Equipment;
using Scada.Server.Modules.Points;

namespace Scada.Server.Modules.Reliability;

/// <summary>以設備為單位的可靠度設定與累計結果。</summary>
internal sealed class ReliabilityService(ScadaDbContext database, TimeProvider clock, ReliabilityTotals totals)
{
    internal sealed record BindingInput(Guid OperatingPointId, double? OperatingValue,
        Guid FaultPointId, double? FaultValue, int? ValidForSeconds = null);

    /// <summary>畫面不設定有效期限時使用；採集每半個期限補記一筆，通訊中斷則立即記錄。</summary>
    private const int DefaultValidForSeconds = 600;

    /// <summary>運轉與過載可用同一點位的不同值，不可是同一訊號。</summary>
    public static bool TryRead(BindingInput input, out double operatingValue, out double faultValue, out int validFor)
    {
        operatingValue = input.OperatingValue ?? double.NaN;
        faultValue = input.FaultValue ?? double.NaN;
        validFor = input.ValidForSeconds ?? DefaultValidForSeconds;
        return validFor is >= 1 and <= 86400 && double.IsFinite(operatingValue) && double.IsFinite(faultValue)
            && (input.OperatingPointId != input.FaultPointId || operatingValue != faultValue);
    }

    /// <summary>PostgreSQL 時間只到微秒。</summary>
    public static DateTime Now(TimeProvider clock)
    {
        DateTime current = clock.GetUtcNow().UtcDateTime;
        return current.AddTicks(-(current.Ticks % TimeSpan.TicksPerMicrosecond));
    }

    public static async Task<IReadOnlyDictionary<Guid, TimeSpan>> HeartbeatIntervalsAsync(ScadaDbContext database,
        CancellationToken cancellationToken)
    {
        List<ReliabilityBinding> all = await database.Set<ReliabilityBinding>().AsNoTracking()
            .ToListAsync(cancellationToken);
        return all
            .GroupBy(binding => binding.EquipmentId)
            .Select(group => group.MaxBy(binding => binding.EffectiveAt)!)
            .SelectMany(binding => new[]
            {
                (PointId: binding.OperatingPointId, binding.ValidForSeconds),
                (PointId: binding.FaultPointId, binding.ValidForSeconds),
            })
            .Where(signal => signal.PointId is not null)
            .GroupBy(signal => signal.PointId!.Value)
            .ToDictionary(group => group.Key, group => TimeSpan.FromSeconds(group.Min(signal => signal.ValidForSeconds) / 2.0));
    }

    internal sealed record BindingResponse(Guid EquipmentId, DateTime EffectiveAt, Guid? OperatingPointId,
        double? OperatingValue, Guid? FaultPointId, double? FaultValue, int ValidForSeconds, bool NeedsReselection);

    internal sealed record ResultResponse(Guid EquipmentId, DateTime From, DateTime To, double? OperatingSeconds,
        double? OverloadSeconds, double? OfflineSeconds, double? Percent, bool HasAccumulatedTime,
        bool NeedsReselection);

    /// <summary>點位已移除時該點位的值一併不回傳，另一個點位維持原選擇。</summary>
    private static BindingResponse ToResponse(ReliabilityBinding binding) =>
        new(binding.EquipmentId, binding.EffectiveAt,
            binding.OperatingPointId, binding.OperatingPointId is null ? null : binding.OperatingValue,
            binding.FaultPointId, binding.FaultPointId is null ? null : binding.FaultValue,
            binding.ValidForSeconds, binding.NeedsReselection);

    private IQueryable<ReliabilityBinding> Revisions(Guid equipmentId) =>
        database.Set<ReliabilityBinding>().AsNoTracking().Where(binding => binding.EquipmentId == equipmentId)
            .OrderBy(binding => binding.EffectiveAt);

    private async Task<ILookup<Guid, ReliabilityBinding>> AllRevisionsAsync(CancellationToken token) =>
        (await database.Set<ReliabilityBinding>().AsNoTracking().OrderBy(binding => binding.EffectiveAt)
            .ToListAsync(token)).ToLookup(binding => binding.EquipmentId);

    public async Task<OperationResult> ListAsync(CancellationToken token)
    {
        ILookup<Guid, ReliabilityBinding> all = await AllRevisionsAsync(token);
        return OperationResult.Completed(all.OrderBy(group => group.Key)
            .Select(group => ToResponse(group.Last())).ToArray());
    }

    public async Task<OperationResult> SaveAsync(Guid equipmentId, BindingInput input,
        CancellationToken token)
    {
        if (!TryRead(input, out double operatingValue, out double faultValue, out int validFor))
        {
            return OperationResult.Invalid;
        }

        if (!await database.Set<EquipmentItem>().AnyAsync(item => item.Id == equipmentId, token))
        {
            return OperationResult.Missing;
        }

        Guid[] pointIds = [.. new[] { input.OperatingPointId, input.FaultPointId }.Distinct()];
        int signals = await database.Set<EquipmentPoint>().CountAsync(setting =>
            setting.EquipmentId == equipmentId && !setting.Writable && pointIds.Contains(setting.PointId), token);
        if (signals != pointIds.Length)
        {
            return OperationResult.Invalid;
        }

        ReliabilityBinding? latest = await Revisions(equipmentId).LastOrDefaultAsync(token);
        DateTime effectiveAt = Now(clock);
        ReliabilityBinding binding = new(equipmentId, effectiveAt, input.OperatingPointId, operatingValue,
            input.FaultPointId, faultValue, validFor);
        if (latest is not null && latest with { EffectiveAt = effectiveAt } == binding)
        {
            return OperationResult.Completed(ToResponse(latest));
        }
        if (latest is not null && effectiveAt <= latest.EffectiveAt)
        {
            return OperationResult.Conflict;
        }

        database.Add(binding);
        try
        {
            await database.SaveChangesAsync(token);
        }
        catch (DbUpdateException error) when (error.InnerException is PostgresException
        { SqlState: PostgresErrorCodes.UniqueViolation or PostgresErrorCodes.ForeignKeyViolation })
        {
            return OperationResult.Conflict;
        }
        return OperationResult.Completed(ToResponse(binding));
    }

    /// <summary>刪除過期讀值前，把各版設定到 <paramref name="cutoff"/> 為止的累計存起來，刪除後的時數與可靠度才不會改變。</summary>
    public async Task CarryForwardAsync(DateTime cutoff, CancellationToken token)
    {
        DateTime now = Now(clock);
        Dictionary<(Guid, DateTime), ReliabilityCarryover> carryovers = await CarryoversAsync(token);
        foreach (IGrouping<Guid, ReliabilityBinding> group in await AllRevisionsAsync(token))
        {
            List<ReliabilityBinding> revisions = [.. group];
            foreach ((ReliabilityBinding binding, DateTime start, DateTime end) in
                Periods(revisions, revisions[0].EffectiveAt, cutoff))
            {
                ReliabilityCarryover? saved = carryovers.GetValueOrDefault((binding.EquipmentId, binding.EffectiveAt));
                if (saved?.Through >= end)
                {
                    continue;
                }

                ReliabilityTotal total = await totals.AccumulateAsync(binding, start, end, now, SamplesAsync, saved, token);
                if (saved is null)
                {
                    database.Add(new ReliabilityCarryover
                    {
                        EquipmentId = binding.EquipmentId,
                        EffectiveAt = binding.EffectiveAt,
                        Through = end,
                        Operating = total.Operating,
                        Overload = total.Overload,
                        Offline = total.Offline
                    });
                    continue;
                }

                (saved.Through, saved.Operating, saved.Overload, saved.Offline) =
                    (end, total.Operating, total.Overload, total.Offline);
            }
        }

        await database.SaveChangesAsync(token);
    }

    private Task<Dictionary<(Guid, DateTime), ReliabilityCarryover>> CarryoversAsync(CancellationToken token) =>
        database.Set<ReliabilityCarryover>().ToDictionaryAsync(item => (item.EquipmentId, item.EffectiveAt), token);

    /// <summary>不再分析這台設備；設定版本一併移除。</summary>
    public async Task<OperationResult> DeleteAsync(Guid equipmentId, CancellationToken token)
    {
        int deleted = await database.Set<ReliabilityBinding>()
            .Where(binding => binding.EquipmentId == equipmentId)
            .ExecuteDeleteAsync(token);
        return deleted == 0 ? OperationResult.Missing : OperationResult.Applied;
    }

    public async Task<OperationResult> ReportAsync(Guid equipmentId, DateTimeOffset from, DateTimeOffset to,
        CancellationToken token)
    {
        if (from >= to || to > clock.GetUtcNow())
        {
            return OperationResult.Invalid;
        }

        List<ReliabilityBinding> revisions = await Revisions(equipmentId).ToListAsync(token);
        if (revisions.Count == 0 || revisions[^1].NeedsReselection)
        {
            return OperationResult.Missing;
        }

        ReliabilityReport total = await AccumulateAsync(revisions,
            from.UtcDateTime, to.UtcDateTime, token);
        return OperationResult.Completed(ToReport(equipmentId, from.UtcDateTime,
            to.UtcDateTime, total));
    }

    /// <summary>各設備自第一版設定累計到現在的結果；需重新選擇點位的設備不提供時數。</summary>
    public async Task<OperationResult> ResultsAsync(CancellationToken token)
    {
        DateTime to = Now(clock);
        Dictionary<(Guid, DateTime), ReliabilityCarryover> carryovers = await CarryoversAsync(token);
        List<ResultResponse> results = [];
        foreach (IGrouping<Guid, ReliabilityBinding> group in (await AllRevisionsAsync(token)).OrderBy(group => group.Key))
        {
            ReliabilityBinding[] revisions = [.. group];
            DateTime from = revisions[0].EffectiveAt;
            if (revisions[^1].NeedsReselection)
            {
                results.Add(new(group.Key, from, to, null, null, null, null, false, true));
                continue;
            }
            ReliabilityTotal total = ReliabilityTotal.Zero;
            foreach ((ReliabilityBinding binding, DateTime start, DateTime end) in Periods(revisions, from, to))
            {
                total = total.Add(await totals.AccumulateAsync(binding, start, end, to, SamplesAsync,
                    carryovers.GetValueOrDefault((binding.EquipmentId, binding.EffectiveAt)), token));
            }
            results.Add(new(group.Key, from, to, total.Operating.TotalSeconds, total.Overload.TotalSeconds,
                total.Offline.TotalSeconds, total.Percent, total.HasAccumulatedTime, false));
        }
        return OperationResult.Completed(results);
    }

    /// <summary>依生效時間排序的各版設定在查詢區間內各自涵蓋的時段。</summary>
    /// <summary>各設備在一段期間內的運轉、過載與離線時數，算法與可靠度分析相同；subsystems 為 null 代表不受限。</summary>
    public async Task<IReadOnlyList<EquipmentRuntime>> RuntimesAsync(DateTime from, DateTime to, string[]? subsystems,
        CancellationToken token)
    {
        ILookup<Guid, ReliabilityBinding> all = await AllRevisionsAsync(token);
        Guid[] bound = [.. all.Select(group => group.Key)];
        List<EquipmentItem> equipment = await database.Set<EquipmentItem>().AsNoTracking()
            .Where(item => bound.Contains(item.Id) && (subsystems == null || subsystems.Contains(item.SubsystemId)))
            .OrderBy(item => item.Name).ThenBy(item => item.Id).ToListAsync(token);
        Dictionary<(Guid, DateTime), ReliabilityCarryover> carryovers = await CarryoversAsync(token);
        List<EquipmentRuntime> runtimes = [];
        foreach (EquipmentItem item in equipment)
        {
            ReliabilityBinding[] revisions = [.. all[item.Id]];
            ReliabilityTotal total = ReliabilityTotal.Zero;
            if (!revisions[^1].NeedsReselection)
            {
                foreach ((ReliabilityBinding binding, DateTime start, DateTime end) in Periods(revisions, from, to))
                {
                    total = total.Add(await totals.AccumulateAsync(binding, start, end, Now(clock), SamplesAsync,
                        carryovers.GetValueOrDefault((binding.EquipmentId, binding.EffectiveAt)), token));
                }
            }

            runtimes.Add(total.HasAccumulatedTime
                ? new(item.Id, item.Name, item.SubsystemId, total.Operating.TotalSeconds, total.Overload.TotalSeconds,
                    total.Offline.TotalSeconds)
                : new(item.Id, item.Name, item.SubsystemId, null, null, null));
        }

        return runtimes;
    }

    private static IEnumerable<(ReliabilityBinding Binding, DateTime From, DateTime To)> Periods(
        IReadOnlyList<ReliabilityBinding> revisions, DateTime fromUtc, DateTime toUtc)
    {
        for (int index = 0; index < revisions.Count; index++)
        {
            ReliabilityBinding binding = revisions[index];
            DateTime start = binding.EffectiveAt > fromUtc ? binding.EffectiveAt : fromUtc;
            DateTime end = index + 1 < revisions.Count && revisions[index + 1].EffectiveAt < toUtc
                ? revisions[index + 1].EffectiveAt : toUtc;
            // 等待重新選擇點位的期間不累計
            if (end > start && !binding.NeedsReselection)
            {
                yield return (binding, start, end);
            }
        }
    }

    private async Task<IReadOnlyList<PointSample>> SamplesAsync(ReliabilityBinding binding, DateTime from, DateTime to,
        CancellationToken cancellationToken) =>
        await database.Set<PointSample>().AsNoTracking()
            .Where(sample => (sample.PointId == binding.OperatingPointId || sample.PointId == binding.FaultPointId)
                && sample.SampledAt >= from && sample.SampledAt < to)
            .OrderBy(sample => sample.SampledAt).ToListAsync(cancellationToken);

    /// <summary>查詢區間的累計與逐段明細。</summary>
    private async Task<ReliabilityReport> AccumulateAsync(
        IReadOnlyList<ReliabilityBinding> revisions, DateTime fromUtc, DateTime toUtc,
        CancellationToken cancellationToken)
    {
        ReliabilityTotal total = ReliabilityTotal.Zero;
        List<ReliabilityInterval> intervals = [];
        foreach ((ReliabilityBinding binding, DateTime start, DateTime end) in Periods(revisions, fromUtc, toUtc))
        {
            ReliabilityReport report = await ReliabilityTotals.CalculateAsync(
                binding, start, end, SamplesAsync, cancellationToken);
            total = total.Add(report.Total);
            intervals.AddRange(report.Intervals);
        }

        return new ReliabilityReport(total.Operating, total.Overload, total.Offline, intervals);
    }

    private static object ToReport(Guid equipmentId, DateTime from, DateTime to,
        ReliabilityReport total) => new
        {
            equipmentId,
            from,
            to,
            operatingSeconds = total.Operating.TotalSeconds,
            overloadSeconds = total.Overload.TotalSeconds,
            offlineSeconds = total.Offline.TotalSeconds,
            total.Percent,
            hasAccumulatedTime = total.Total.HasAccumulatedTime,
            total.Intervals,
        };
}

using Microsoft.EntityFrameworkCore;
using Npgsql;
using Scada.Server.Database;
using Scada.Server.Modules.Equipment;
using Scada.Server.Modules.Points;
using static Scada.Server.Modules.Reliability.ReliabilityBindingMaintenance;

namespace Scada.Server.Modules.Reliability;

/// <summary>以設備為單位的可靠度設定與累計結果。</summary>
internal sealed class ReliabilityEquipmentService(ScadaDbContext database, TimeProvider clock)
{
    internal sealed record BindingResponse(Guid EquipmentId, DateTime EffectiveAt, Guid? OperatingPointId,
        double? OperatingValue, Guid? FaultPointId, double? FaultValue, int ValidForSeconds, bool NeedsReselection);

    internal sealed record ResultResponse(Guid EquipmentId, DateTime From, DateTime To, double? OperatingSeconds,
        double? OverloadSeconds, double? OfflineSeconds, double? Percent, bool HasAccumulatedTime,
        bool NeedsReselection);

    private static BindingResponse ToResponse(Guid equipmentId, ReliabilityBinding binding) =>
        NeedsReselection(binding)
            ? new(equipmentId, binding.EffectiveAt, null, null, null, null, binding.ValidForSeconds, true)
            : new(equipmentId, binding.EffectiveAt, binding.OperatingPointId, binding.OperatingValue,
                binding.FaultPointId, binding.FaultValue, binding.ValidForSeconds, false);

    private async Task<List<ReliabilityBinding>> RevisionsAsync(Guid equipmentId, CancellationToken token) =>
        await OwnedBindings(database).Where(owned => owned.EquipmentId == equipmentId)
            .Select(owned => owned.Binding).ToListAsync(token);

    private async Task<ILookup<Guid, ReliabilityBinding>> AllRevisionsAsync(CancellationToken token) =>
        (await OwnedBindings(database).Where(owned => owned.EquipmentId != null).ToListAsync(token))
        .OrderBy(owned => owned.Binding.EffectiveAt)
        .ToLookup(owned => owned.EquipmentId!.Value, owned => owned.Binding);

    public async Task<OperationResult> ListAsync(CancellationToken token)
    {
        ILookup<Guid, ReliabilityBinding> all = await AllRevisionsAsync(token);
        return OperationResult.Completed(all.OrderBy(group => group.Key)
            .Select(group => ToResponse(group.Key, group.Last())).ToArray());
    }

    public async Task<OperationResult> SaveAsync(Guid equipmentId, ReliabilityService.BindingInput input,
        CancellationToken token)
    {
        if (!ReliabilityService.TryRead(input, out double operatingValue, out double faultValue, out int validFor))
        {
            return OperationResult.Invalid;
        }

        if (!await database.Set<EquipmentItem>().AnyAsync(item => item.Id == equipmentId, token))
        {
            return OperationResult.Missing;
        }

        Guid[] pointIds = [.. new[] { input.OperatingPointId, input.FaultPointId }.Distinct()];
        var signals = await (from setting in database.Set<EquipmentPoint>()
                             join point in database.Set<Point>() on setting.PointId equals point.Id
                             where setting.EquipmentId == equipmentId && !setting.Writable && pointIds.Contains(point.Id)
                             select new { point.Id, point.DeviceId }).ToListAsync(token);
        if (signals.Count != pointIds.Length)
        {
            return OperationResult.Invalid;
        }

        ReliabilityBinding? latest = (await RevisionsAsync(equipmentId, token)).MaxBy(item => item.EffectiveAt);
        DateTime effectiveAt = ReliabilityService.Now(clock);
        ReliabilityBinding binding = new(signals.Single(point => point.Id == input.OperatingPointId).DeviceId,
            effectiveAt, input.OperatingPointId, operatingValue, input.FaultPointId, faultValue, validFor);
        if (latest is not null && latest with { DeviceId = binding.DeviceId, EffectiveAt = effectiveAt } == binding)
        {
            return OperationResult.Completed(ToResponse(equipmentId, latest));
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
        return OperationResult.Completed(ToResponse(equipmentId, binding));
    }

    /// <summary>不再分析這台設備；設定版本一併移除。</summary>
    public async Task<OperationResult> DeleteAsync(Guid equipmentId, CancellationToken token)
    {
        int deleted = await database.Set<ReliabilityBinding>()
            .Where(binding => database.Set<EquipmentPoint>().Any(point =>
                point.PointId == binding.OperatingPointId && point.EquipmentId == equipmentId))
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

        List<ReliabilityBinding> revisions = [.. (await RevisionsAsync(equipmentId, token))
            .OrderBy(binding => binding.EffectiveAt)];
        if (revisions.Count == 0 || NeedsReselection(revisions[^1]))
        {
            return OperationResult.Missing;
        }

        ReliabilityReport total = await ReliabilityService.AccumulateAsync(database, revisions,
            from.UtcDateTime, to.UtcDateTime, token);
        return OperationResult.Completed(ReliabilityService.ToReport(null, equipmentId, from.UtcDateTime,
            to.UtcDateTime, total));
    }

    /// <summary>各設備自第一版設定累計到現在的結果；需重新選擇點位的設備不提供時數。</summary>
    public async Task<OperationResult> ResultsAsync(CancellationToken token)
    {
        DateTime to = ReliabilityService.Now(clock);
        List<ResultResponse> results = [];
        foreach (IGrouping<Guid, ReliabilityBinding> group in (await AllRevisionsAsync(token)).OrderBy(group => group.Key))
        {
            ReliabilityBinding[] revisions = [.. group];
            DateTime from = revisions[0].EffectiveAt;
            if (NeedsReselection(revisions[^1]))
            {
                results.Add(new(group.Key, from, to, null, null, null, null, false, true));
                continue;
            }
            ReliabilityReport total = await ReliabilityService.AccumulateAsync(database, revisions, from, to, token);
            results.Add(new(group.Key, from, to, total.Operating.TotalSeconds, total.Overload.TotalSeconds,
                total.Offline.TotalSeconds, total.Percent,
                total.Operating != TimeSpan.Zero || total.Overload != TimeSpan.Zero, false));
        }
        return OperationResult.Completed(results);
    }
}

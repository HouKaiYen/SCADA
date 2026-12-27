using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Acquisition;

namespace Scada.Server.Modules.Reliability;

/// <summary>讀取可靠度的設定版本、累計結轉與點位讀值。</summary>
internal sealed class ReliabilityReader(ScadaDbContext database)
{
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

    public IQueryable<ReliabilityBinding> Revisions(Guid equipmentId) =>
        database.Set<ReliabilityBinding>().AsNoTracking().Where(binding => binding.EquipmentId == equipmentId)
            .OrderBy(binding => binding.EffectiveAt);

    public async Task<ILookup<Guid, ReliabilityBinding>> AllRevisionsAsync(CancellationToken token) =>
        (await database.Set<ReliabilityBinding>().AsNoTracking().OrderBy(binding => binding.EffectiveAt)
            .ToListAsync(token)).ToLookup(binding => binding.EquipmentId);

    public Task<Dictionary<(Guid, DateTime), ReliabilityCarryover>> CarryoversAsync(CancellationToken token) =>
        database.Set<ReliabilityCarryover>().ToDictionaryAsync(item => (item.EquipmentId, item.EffectiveAt), token);

    public async Task<IReadOnlyList<PointSample>> SamplesAsync(ReliabilityBinding binding, DateTime from, DateTime to,
        CancellationToken cancellationToken) =>
        await database.Set<PointSample>().AsNoTracking()
            .Where(sample => (sample.PointId == binding.OperatingPointId || sample.PointId == binding.FaultPointId)
                && sample.SampledAt >= from && sample.SampledAt < to)
            .OrderBy(sample => sample.SampledAt).ToListAsync(cancellationToken);
}

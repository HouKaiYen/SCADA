using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Acquisition;
using Scada.Server.Modules.Alarms;

namespace Scada.Server.Modules.Energy;

/// <summary>需量來源電表目前的功率。</summary>
internal sealed class DemandMeter(ScadaDbContext database, ISamplingProgress sampling, TimeProvider clock)
{
    /// <summary>採集超過這段時間沒有完成任何一輪時，保存的讀值視為過期。</summary>
    private static readonly TimeSpan Fresh = TimeSpan.FromSeconds(10);
    private const string Power = "power";

    /// <summary>不推算：任一成員沒有功率點位、通訊中斷或讀值過期時為 null。</summary>
    public async Task<double?> ReadAsync(Guid? sourceId, CancellationToken token)
    {
        if (sourceId is not Guid source || sampling.LastRound is not { } round
            || clock.GetUtcNow().UtcDateTime - round.StartedAt > Fresh)
        {
            return null;
        }

        Guid[] members = await database.Set<VirtualMeter>().AnyAsync(item => item.Id == source, token)
            ? await database.Set<VirtualMeterMember>().Where(item => item.VirtualMeterId == source)
                .Select(item => item.EquipmentId).ToArrayAsync(token)
            : [source];
        Guid[] points = await database.Set<MeterPointItem>()
            .Where(item => members.Contains(item.EquipmentId) && item.Item == Power)
            .Select(item => item.PointId).ToArrayAsync(token);
        if (members.Length == 0 || points.Length != members.Length || points.Any(round.Waiting.Contains))
        {
            return null;
        }

        double total = 0;
        foreach (Guid point in points)
        {
            PointSample? latest = await database.Set<PointSample>().AsNoTracking()
                .Where(sample => sample.PointId == point).OrderByDescending(sample => sample.SampledAt)
                .FirstOrDefaultAsync(token);
            if (latest is not { Quality: "good", Value: double value })
            {
                return null;
            }

            total += value;
        }

        return total;
    }
}

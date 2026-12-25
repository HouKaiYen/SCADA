using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Energy;
using Scada.Server.Modules.Equipment;
using Scada.Server.Modules.Points;

namespace Scada.Server.Modules.Acquisition;

/// <summary>一個水電表點位的儲存規則，以及上一筆留存的歷史。</summary>
internal sealed record MeterHistory(MeterSampling Rule, PointSample? Kept)
{
    /// <summary>能源管理子系統的設備點位：點位自訂值優先，否則採案場預設。</summary>
    public static async Task<IReadOnlyDictionary<Guid, MeterHistory>> LoadAsync(ScadaDbContext database,
        IEnumerable<Guid> excluded, CancellationToken token)
    {
        Guid[] skipped = [.. excluded];
        var points = await (from setting in database.Set<EquipmentPoint>()
                            join equipment in database.Set<EquipmentItem>() on setting.EquipmentId equals equipment.Id
                            where equipment.SubsystemId == MeterCatalog.Subsystem && !skipped.Contains(setting.PointId)
                            select new
                            {
                                setting.PointId,
                                setting.HistoryPeriodSec,
                                setting.HistoryChangeBy,
                                Kept = database.Set<PointSample>()
                                    .Where(sample => sample.PointId == setting.PointId && !sample.CurrentOnly)
                                    .OrderByDescending(sample => sample.SampledAt).FirstOrDefault()
                            }).AsNoTracking().ToListAsync(token);
        if (points.Count == 0)
        {
            return new Dictionary<Guid, MeterHistory>();
        }

        MeterSamplingDefaults? defaults = await database.Set<MeterSamplingDefaults>().AsNoTracking()
            .SingleOrDefaultAsync(token);
        MeterSampling site = defaults is null
            ? MeterSampling.Default
            : new(TimeSpan.FromSeconds(defaults.PeriodSec), defaults.ChangeBy);
        return points.ToDictionary(point => point.PointId, point => new MeterHistory(new MeterSampling(
            point.HistoryPeriodSec is int period ? TimeSpan.FromSeconds(period) : site.Period,
            point.HistoryChangeBy ?? site.ChangeBy), point.Kept));
    }
}

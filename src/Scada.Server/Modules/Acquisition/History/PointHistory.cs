using Scada.Server.Modules.Energy.Meters;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Energy;
using Scada.Server.Modules.Equipment;
using Scada.Server.Modules.Points;

namespace Scada.Server.Modules.Acquisition.History;

/// <summary>一個數值點位的儲存規則，以及上一筆留存的歷史。</summary>
internal sealed record PointHistory(HistorySampling Rule, PointSample? Kept)
{
    /// <summary>能源管理的點位：自訂值優先，否則採案場預設。其他子系統只包含選擇要記錄的點位。</summary>
    public static async Task<IReadOnlyDictionary<Guid, PointHistory>> LoadAsync(ScadaDbContext database,
        IEnumerable<Guid> excluded, CancellationToken token)
    {
        Guid[] skipped = [.. excluded];
        IQueryable<PointSample> kept = LatestSamples.Kept(database);
        var points = await (from setting in database.Set<EquipmentPoint>()
                            join equipment in database.Set<EquipmentItem>() on setting.EquipmentId equals equipment.Id
                            let isMeter = equipment.SubsystemId == MeterCatalog.Subsystem
                            where (isMeter || setting.HistoryPeriodSec != null || setting.HistoryChangeBy != null)
                                && !skipped.Contains(setting.PointId)
                            select new
                            {
                                setting.PointId,
                                IsMeter = isMeter,
                                setting.HistoryPeriodSec,
                                setting.HistoryChangeBy,
                                Kept = kept.SingleOrDefault(sample => sample.PointId == setting.PointId)
                            }).AsNoTracking().ToListAsync(token);
        if (points.Count == 0)
        {
            return new Dictionary<Guid, PointHistory>();
        }

        MeterSamplingDefaults? defaults = await database.Set<MeterSamplingDefaults>().AsNoTracking()
            .SingleOrDefaultAsync(token);
        HistorySampling site = defaults is null
            ? HistorySampling.Default
            : new(TimeSpan.FromSeconds(defaults.PeriodSec), defaults.ChangeBy);
        return points.ToDictionary(point => point.PointId, point => new PointHistory(
            point.IsMeter
                ? new HistorySampling(
                    point.HistoryPeriodSec is int period ? TimeSpan.FromSeconds(period) : site.Period,
                    point.HistoryChangeBy ?? site.ChangeBy)
                : HistorySampling.ForPoint(point.HistoryPeriodSec, point.HistoryChangeBy)!, point.Kept));
    }
}

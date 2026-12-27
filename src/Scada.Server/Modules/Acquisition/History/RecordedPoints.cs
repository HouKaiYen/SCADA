using Scada.Server.Modules.Energy.Meters;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Acquisition.Decoding;
using Scada.Server.Modules.Equipment;
using Scada.Server.Modules.Points;

namespace Scada.Server.Modules.Acquisition.History;

/// <summary>可查詢歷史的數值點位；Recording 為 false 代表已停止記錄，只剩先前保存的資料。</summary>
internal sealed record RecordedPoint(Guid Id, string Name, string Unit, Guid EquipmentId, string EquipmentName,
    string SubsystemId, bool Recording);

internal sealed class RecordedPoints(ScadaDbContext database)
{
    /// <summary>正在記錄或仍有保存歷史的數值點位；subsystems 為 null 代表不受限。</summary>
    public async Task<IReadOnlyList<RecordedPoint>> ListAsync(string[]? subsystems, CancellationToken token)
    {
        var points = await (from setting in database.Set<EquipmentPoint>()
                            join equipment in database.Set<EquipmentItem>() on setting.EquipmentId equals equipment.Id
                            join point in database.Set<Point>() on setting.PointId equals point.Id
                            join decoding in database.Set<PointDecodingConfiguration>() on point.Id equals decoding.PointId
                            let recording = equipment.SubsystemId == MeterCatalog.Subsystem
                                || setting.HistoryPeriodSec != null || setting.HistoryChangeBy != null
                            where (subsystems == null || subsystems.Contains(equipment.SubsystemId))
                                && (recording || database.Set<PointSample>()
                                    .Any(sample => sample.PointId == point.Id && !sample.CurrentOnly))
                            orderby equipment.Name, equipment.Id, setting.DisplayOrder, point.Id
                            select new
                            {
                                Decoding = decoding,
                                Item = new RecordedPoint(point.Id, point.Name, setting.Unit, equipment.Id, equipment.Name,
                                    equipment.SubsystemId, recording)
                            }).AsNoTracking().ToListAsync(token);
        return [.. points.Where(point => point.Decoding.ReadRule().IsNumeric()).Select(point => point.Item)];
    }
}

using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Equipment;

namespace Scada.Server.Modules.Graphics.Layouts;

internal sealed class EquipmentMarkers(ScadaDbContext database) : IEquipmentMarkers
{
    public async Task RemoveAsync(EquipmentPlacement[] removed, CancellationToken token)
    {
        foreach (EquipmentPlacement entry in removed)
        {
            database.RemoveRange(await database.Set<GraphicEquipmentMarker>().Where(marker =>
                marker.EquipmentId == entry.EquipmentId && marker.SubsystemId == entry.SubsystemId
                && marker.PageId == entry.PageId).ToListAsync(token));
        }
    }

    public async Task RemoveAsync(PointPlacement[] removed, CancellationToken token)
    {
        foreach (PointPlacement entry in removed)
        {
            database.RemoveRange(await database.Set<GraphicPointMarker>().Where(marker =>
                marker.PointId == entry.PointId && marker.SubsystemId == entry.SubsystemId
                && marker.PageId == entry.PageId).ToListAsync(token));
        }
    }
}

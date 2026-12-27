using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Equipment;

namespace Scada.Server.Modules.Energy.Meters;

/// <summary>能源管理的實體水電表清單：能源管理子系統的設備，未設定類型者視為電表。</summary>
internal static class MeterDirectory
{
    internal sealed record Entry(Guid EquipmentId, string Name, string Kind);

    public static async Task<List<Entry>> ReadAsync(ScadaDbContext database, CancellationToken token)
    {
        return await (from equipment in database.Set<EquipmentItem>().AsNoTracking()
                      where equipment.SubsystemId == MeterCatalog.Subsystem
                      join meter in database.Set<Meter>() on equipment.Id equals meter.EquipmentId into settings
                      from meter in settings.DefaultIfEmpty()
                      orderby equipment.Name, equipment.Id
                      select new Entry(equipment.Id, equipment.Name, meter == null ? MeterCatalog.Electric : meter.Kind))
            .ToListAsync(token);
    }
}

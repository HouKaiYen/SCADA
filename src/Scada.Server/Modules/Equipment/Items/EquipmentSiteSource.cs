using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Site;

namespace Scada.Server.Modules.Equipment.Items;

/// <summary>提供案場配置所需的設備所在位置。</summary>
internal sealed class EquipmentSiteSource(ScadaDbContext database) : ISiteEquipmentSource
{
    public async Task<IReadOnlyList<SiteEquipment>> ListAsync(CancellationToken token) =>
        await database.Set<EquipmentItem>().AsNoTracking()
            .Select(item => new SiteEquipment(item.Id, item.Name, item.SubsystemId, item.PageId))
            .ToListAsync(token);
}

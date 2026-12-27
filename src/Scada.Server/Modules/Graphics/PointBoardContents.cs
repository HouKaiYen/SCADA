using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Equipment;

namespace Scada.Server.Modules.Graphics;

internal sealed class PointBoardContents(ScadaDbContext database) : IPointBoardContents
{
    public async Task<bool> ShowsAnyAsync(string subsystemId, Guid pageId, Guid equipmentId, Guid[] pointIds,
        CancellationToken token)
    {
        string? layout = await database.Set<GraphicPage>().AsNoTracking()
            .Where(graphic => graphic.SubsystemId == subsystemId && graphic.PageId == pageId)
            .Select(graphic => graphic.Layout).SingleOrDefaultAsync(token);
        HashSet<string> wanted = [equipmentId.ToString(), .. pointIds.Select(id => id.ToString())];
        return PointBoardLayout.Read(layout).SelectMany(section => section.Items ?? [])
            .Any(entry => entry is not null && entry.Kind != PointBoardLayout.Group && wanted.Contains(entry.Id!));
    }
}

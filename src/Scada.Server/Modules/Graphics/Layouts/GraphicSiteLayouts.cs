using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Site;

namespace Scada.Server.Modules.Graphics.Layouts;

/// <summary>圖控版面跟著子系統使用的頁面。</summary>
internal sealed class GraphicSiteLayouts(ScadaDbContext database) : ISiteLayoutSource
{
    public async Task<IReadOnlyList<SiteLayout>> RemovedByAsync(SiteLayoutChange change, CancellationToken token)
    {
        List<SiteLayout> drawn = await database.Set<GraphicPage>().AsNoTracking()
            .Select(page => new SiteLayout(page.SubsystemId, page.PageId)).ToListAsync(token);
        return [.. drawn.Where(page => !change.Links.Contains((page.SubsystemId, page.PageId)))];
    }
}

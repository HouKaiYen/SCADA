using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;

namespace Scada.Server.Modules.Site.Configuration;

/// <summary>讀出回傳給前端的案場配置。</summary>
internal sealed class SiteConfigurationReader(ScadaDbContext database)
{
    public async Task<object> ReadAsync(string[]? only, CancellationToken token, bool visitor = false)
    {
        SiteConfiguration site = await database.Set<SiteConfiguration>().AsNoTracking().SingleAsync(token);
        List<SitePage> pages = await database.Set<SitePage>().AsNoTracking().OrderBy(page => page.SortOrder)
            .ToListAsync(token);
        Dictionary<string, SiteSubsystem> stored = await database.Set<SiteSubsystem>().AsNoTracking()
            .ToDictionaryAsync(item => item.Id, token);
        Dictionary<Guid, int> order = pages.Select((page, index) => (page.Id, index)).ToDictionary();
        ILookup<string, Guid> links = (await database.Set<SiteSubsystemPage>().AsNoTracking().ToListAsync(token))
            .ToLookup(link => link.SubsystemId, link => link.PageId);
        if (only is not null)
        {
            HashSet<Guid> shown = [.. only.SelectMany(id => links[id])];
            pages = [.. pages.Where(page => shown.Contains(page.Id))];
        }
        Guid[] planIds = [.. pages.Where(page => page.PlanId is not null).Select(page => page.PlanId!.Value).Distinct()];
        var plans = (await database.Set<SitePlan>().AsNoTracking().Where(plan => planIds.Contains(plan.Id))
            .Select(plan => new { plan.Id, plan.Name, plan.Width, plan.Height }).ToListAsync(token))
            .OrderBy(plan => Array.IndexOf(planIds, plan.Id)).ToList();
        return new
        {
            site.Revision,
            // 免登入查看時不提供案場名稱
            name = visitor ? null : site.Name,
            plans,
            pages = pages.Select(page => new { page.Id, page.Name, page.PlanId, page.Kind }),
            // 尚未儲存過順序時依預設順序；已儲存者依 sort_order。
            subsystems = SiteConfigurationService.SubsystemIds.Select((id, index) => (id, index))
                .Where(item => only is null || only.Contains(item.id))
                .OrderBy(item => stored.TryGetValue(item.id, out SiteSubsystem? row) ? row.SortOrder : item.index)
                .Select(item => item.id).Select(id => new
                {
                    id,
                    enabled = stored.TryGetValue(id, out SiteSubsystem? row) && row.Enabled,
                    pageIds = links[id].OrderBy(pageId => order.GetValueOrDefault(pageId))
                })
        };
    }
}

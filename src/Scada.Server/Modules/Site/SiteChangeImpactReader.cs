using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Cameras;
using Scada.Server.Modules.Graphics;

namespace Scada.Server.Modules.Site;

/// <summary>讀取案場配置變更會波及的設備、圖控版面與攝影機。</summary>
internal sealed class SiteChangeImpactReader(ScadaDbContext database, ISiteEquipmentSource equipment)
{
    /// <summary>因這次變更失去子系統或頁面的設備；Reason 為 subsystem（停用子系統）或 floor（取消頁面）。</summary>
    internal sealed record RemovedLayout(string SubsystemId, string SubsystemName, Guid PageId, string PageName);
    internal sealed record DisplacedEquipment(Guid Id, string Name, string SubsystemId, string SubsystemName,
        Guid? PageId, string? PageName, string Reason);

    /// <summary>
    /// 只比對與已儲存設定的差異（規則同前端 placed-equipment.ts），原本就不符的設備不會擋住其他變更。
    /// </summary>
    public async Task<DisplacedEquipment[]> DisplacedAsync(SiteConfigurationRules.Plan plan, List<SiteSubsystemPage> existingLinks,
        List<SitePage> storedPages, CancellationToken token)
    {
        HashSet<string> enabled = [.. await database.Set<SiteSubsystem>().AsNoTracking()
            .Where(item => item.Enabled).Select(item => item.Id).ToListAsync(token)];
        enabled.ExceptWith(plan.Subsystems.Where(item => item.Enabled).Select(item => item.Id));
        HashSet<(string, Guid)> unlinked = [.. existingLinks.Select(link => (link.SubsystemId, link.PageId))];
        unlinked.ExceptWith(plan.Links.Select(link => (link.SubsystemId, link.PageId)));

        Dictionary<Guid, (int Order, string Name)> pages = storedPages
            .ToDictionary(page => page.Id, page => (page.SortOrder, page.Name));
        IReadOnlyList<SiteEquipment> placed = await equipment.ListAsync(token);
        return [.. placed
            .Select(item => (Item: item, Reason: enabled.Contains(item.SubsystemId) ? "subsystem"
                : item.PageId is Guid page && unlinked.Contains((item.SubsystemId, page)) ? "floor"
                : null))
            .Where(entry => entry.Reason is not null)
            .OrderBy(entry => Array.IndexOf(SiteConfigurationService.SubsystemIds, entry.Item.SubsystemId))
            .ThenBy(entry => entry.Item.PageId is Guid page ? pages[page].Order : -1)
            .ThenBy(entry => entry.Item.Name, StringComparer.Ordinal)
            .Select(entry => new DisplacedEquipment(entry.Item.Id, entry.Item.Name, entry.Item.SubsystemId,
                SiteConfigurationService.SubsystemNameOf(entry.Item.SubsystemId), entry.Item.PageId,
                entry.Item.PageId is Guid page ? pages[page].Name : null, entry.Reason!))];
    }

    /// <summary>這次儲存會取消使用、且已有圖控版面的子系統頁面。</summary>
    public async Task<RemovedLayout[]> RemovedLayoutsAsync(SiteConfigurationRules.Plan plan, List<SitePage> storedPages, CancellationToken token)
    {
        HashSet<(string, Guid)> wanted = [.. plan.Links.Select(link => (link.SubsystemId, link.PageId))];
        Dictionary<Guid, (int Order, string Name)> pages = storedPages
            .ToDictionary(page => page.Id, page => (page.SortOrder, page.Name));
        var drawn = await database.Set<GraphicPage>().AsNoTracking()
            .Select(page => new { page.SubsystemId, page.PageId }).ToListAsync(token);
        // 攝影機跟著頁面本身，頁面刪除時才會移除
        HashSet<Guid> remaining = [.. plan.Pages.Select(page => page.Id)];
        Guid[] filmed = await database.Set<Camera>().Select(camera => camera.PageId).Distinct().ToArrayAsync(token);
        return [.. drawn.Where(page => !wanted.Contains((page.SubsystemId, page.PageId)))
            .Union(filmed.Where(page => !remaining.Contains(page))
                .Select(page => new { SubsystemId = CameraService.Subsystem, PageId = page }))
            .OrderBy(page => Array.IndexOf(SiteConfigurationService.SubsystemIds, page.SubsystemId)).ThenBy(page => pages[page.PageId].Order)
            .Select(page => new RemovedLayout(page.SubsystemId, SiteConfigurationService.SubsystemNameOf(page.SubsystemId), page.PageId,
                pages[page.PageId].Name))];
    }
}

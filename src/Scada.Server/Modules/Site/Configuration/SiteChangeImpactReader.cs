using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;

namespace Scada.Server.Modules.Site.Configuration;

/// <summary>讀取案場配置變更會波及的設備、圖控版面與攝影機。</summary>
internal sealed class SiteChangeImpactReader(ScadaDbContext database, ISiteEquipmentSource equipment,
    IEnumerable<ISiteLayoutSource> layouts)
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
        SiteLayoutChange change = new(plan.Pages.Select(page => page.Id).ToHashSet(), wanted);
        List<SiteLayout> removed = [];
        foreach (ISiteLayoutSource source in layouts)
        {
            removed.AddRange(await source.RemovedByAsync(change, token));
        }
        return [.. removed.Distinct()
            .OrderBy(page => Array.IndexOf(SiteConfigurationService.SubsystemIds, page.SubsystemId)).ThenBy(page => pages[page.PageId].Order)
            .Select(page => new RemovedLayout(page.SubsystemId, SiteConfigurationService.SubsystemNameOf(page.SubsystemId), page.PageId,
                pages[page.PageId].Name))];
    }
}

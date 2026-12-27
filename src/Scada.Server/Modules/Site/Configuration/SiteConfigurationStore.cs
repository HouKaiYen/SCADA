using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;

namespace Scada.Server.Modules.Site.Configuration;

/// <summary>寫入整份案場配置並清除不再使用的平面圖；交易由呼叫端管理。</summary>
internal sealed class SiteConfigurationStore(ScadaDbContext database, TimeProvider clock,
    IEnumerable<ISitePlanUsage> usages)
{
    public async Task ReplaceAsync(SiteConfigurationRules.Plan plan, List<SiteSubsystemPage> existingLinks, CancellationToken token)
    {
        HashSet<SiteSubsystemPage> wanted = [.. plan.Links];
        database.RemoveRange(existingLinks.Where(link => !wanted.Contains(link)));
        await database.SaveChangesAsync(token);

        Guid[] keptIds = [.. plan.Pages.Select(page => page.Id)];
        await database.Set<SitePage>().Where(page => !keptIds.Contains(page.Id)).ExecuteDeleteAsync(token);
        // 先把保留的頁面改成以識別碼命名，避免互換名稱時暫時違反名稱唯一索引。
        await database.Set<SitePage>().ExecuteUpdateAsync(
            update => update.SetProperty(page => page.Name, page => page.Id.ToString()), token);
        List<SitePage> stored = await database.Set<SitePage>().ToListAsync(token);
        foreach (SitePage page in plan.Pages)
        {
            SitePage? row = stored.Find(item => item.Id == page.Id);
            if (row is null)
            {
                database.Add(page);
            }
            else
            {
                database.Entry(row).CurrentValues.SetValues(page);
            }
        }

        List<SiteSubsystem> subsystems = await database.Set<SiteSubsystem>().ToListAsync(token);
        foreach (string id in SiteConfigurationService.SubsystemIds)
        {
            SiteSubsystem desired = plan.Subsystems.FirstOrDefault(item => item.Id == id)
                ?? new SiteSubsystem(id, false, plan.Order.IndexOf(id));
            SiteSubsystem? row = subsystems.Find(item => item.Id == id);
            if (row is null)
            {
                database.Add(desired);
            }
            else
            {
                // 案場配置不修改免登入查看；停用的子系統一併取消開放，重新啟用時不會自己再公開。
                database.Entry(row).CurrentValues.SetValues(desired with { PublicView = desired.Enabled && row.PublicView });
            }
        }
        await database.SaveChangesAsync(token);

        HashSet<SiteSubsystemPage> kept = [.. existingLinks.Where(wanted.Contains)];
        database.AddRange(plan.Links.Where(link => !kept.Contains(link)));
        await database.SaveChangesAsync(token);
    }

    /// <summary>清除沒有頁面與設定版本使用、且上傳超過一天的圖檔；剛上傳、尚未儲存的圖不受影響。</summary>
    public async Task RemoveStalePlansAsync(CancellationToken token)
    {
        DateTimeOffset cutoff = clock.GetUtcNow().AddDays(-1);
        IQueryable<SitePlan> stale = database.Set<SitePlan>()
            .Where(plan => plan.CreatedAt < cutoff && !database.Set<SitePage>().Any(page => page.PlanId == plan.Id));
        foreach (ISitePlanUsage usage in usages)
        {
            IQueryable<Guid> used = usage.UsedPlanIds();
            stale = stale.Where(plan => !used.Any(id => id == plan.Id));
        }
        await stale.ExecuteDeleteAsync(token);
    }
}

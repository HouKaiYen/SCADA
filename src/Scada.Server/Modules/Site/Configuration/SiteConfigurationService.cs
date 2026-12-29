using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Npgsql;
using Scada.Server.Database;
using Scada.Server.Modules.Realtime;

namespace Scada.Server.Modules.Site.Configuration;

/// <summary>案場頁面與子系統配置的讀取與整份替換。</summary>
internal sealed class SiteConfigurationService(ScadaDbContext database, ISiteEquipmentSource equipmentSource,
    IEnumerable<ISiteLayoutSource> layoutSources, IEnumerable<ISitePlanUsage> planUsages, TimeProvider clock, IRealtimeUpdates updates)
{
    private const int MaxPages = 1000;

    internal sealed record PageInput(Guid? Id, string? Name, Guid? PlanId = null, string? Kind = null);
    internal sealed record SubsystemInput(string? Id, bool? Enabled, Guid[]? PageIds);
    /// <summary><c>RemoveLayouts</c> 為 true 表示使用者已確認刪除取消使用頁面的圖控版面。</summary>
    internal sealed record Edit(int? Revision, PageInput[]? Pages, SubsystemInput[]? Subsystems,
        bool? RemoveLayouts = null);

    /// <summary>因這次變更失去子系統或頁面的設備；Reason 為 subsystem（停用子系統）或 floor（取消頁面）。</summary>
    internal sealed record RemovedLayout(string SubsystemId, string SubsystemName, Guid PageId, string PageName);
    internal sealed record DisplacedEquipment(Guid Id, string Name, string SubsystemId, string SubsystemName,
        Guid? PageId, string? PageName, string Reason);

    /// <summary><paramref name="only"/> 有值時（訪客與非工程人員）只回這些子系統、它們的頁面與平面圖。</summary>
    public async Task<OperationResult> GetAsync(string[]? only, bool visitor, CancellationToken token) =>
        OperationResult.Completed(await ReadAsync(only, token, visitor));

    /// <summary>變更案場名稱；空白代表清除。</summary>
    public async Task<OperationResult> SaveNameAsync(string? input, CancellationToken token)
    {
        string? name = input?.Trim() is { Length: > 0 } text ? text : null;
        if (name?.Length > SiteConfiguration.MaxNameLength || name?.Any(char.IsControl) == true)
        {
            ValidationFailure failure = new();
            failure.Add("name", $"案場名稱最多 {SiteConfiguration.MaxNameLength} 字，且不可換行");
            return OperationResult.Rejected(failure);
        }

        await database.Set<SiteConfiguration>().ExecuteUpdateAsync(
            update => update.SetProperty(item => item.Name, name), token);
        return OperationResult.Applied;
    }

    public async Task<OperationResult> SaveAsync(Edit input, CancellationToken token)
    {
        if (input.Revision is not int revision || input.Pages is not { Length: <= MaxPages } pages
            || input.Subsystems is not { } subsystems || pages.Any(page => page?.Id is null || page.Id == Guid.Empty)
            || subsystems.Any(item => item is null || item.Enabled is null || item.PageIds is null))
        {
            return OperationResult.Invalid;
        }

        await using IDbContextTransaction transaction = await database.Database.BeginTransactionAsync(token);
        int current = await database.Database
            .SqlQuery<int>($"SELECT revision AS \"Value\" FROM scada_site_configuration WHERE singleton FOR UPDATE")
            .SingleAsync(token);
        if (current != revision || revision == int.MaxValue)
        {
            return OperationResult.Conflict;
        }

        List<SiteSubsystemPage> existingLinks = await database.Set<SiteSubsystemPage>().ToListAsync(token);
        List<SitePage> storedPages = await database.Set<SitePage>().AsNoTracking().OrderBy(page => page.SortOrder)
            .ToListAsync(token);
        Dictionary<Guid, SitePage> existingPages = storedPages.ToDictionary(page => page.Id);
        HashSet<Guid> knownPlans = [.. await database.Set<SitePlan>().Select(plan => plan.Id).ToListAsync(token)];
        ValidationFailure failure = SiteConfigurationRules.Validate(pages, subsystems, existingPages, knownPlans);
        if (failure.HasErrors)
        {
            return OperationResult.Rejected(failure);
        }

        SiteConfigurationRules.Plan plan = SiteConfigurationRules.ToPlan(pages, subsystems);
        DisplacedEquipment[] displaced = await DisplacedAsync(plan, existingLinks, storedPages, token);
        if (displaced.Length > 0)
        {
            return InUse(displaced);
        }

        if (input.RemoveLayouts != true)
        {
            RemovedLayout[] layouts = await RemovedLayoutsAsync(plan, storedPages, token);
            if (layouts.Length > 0)
            {
                return OperationResult.ConflictBecause("layoutsInUse", "有圖控版面會一併刪除，請確認後再儲存。",
                    layouts: layouts);
            }
        }

        try
        {
            await ReplaceAsync(plan, existingLinks, token);
            await RemoveStalePlansAsync(token);
            await database.Set<SiteConfiguration>().ExecuteUpdateAsync(
                update => update.SetProperty(item => item.Revision, revision + 1), token);
            await transaction.CommitAsync(token);
        }
        catch (DbUpdateException error) when (error.InnerException is PostgresException
        {
            SqlState: PostgresErrorCodes.RestrictViolation or PostgresErrorCodes.ForeignKeyViolation
        })
        {
            // 檢查之後才新增到頁面的設備由資料庫外鍵擋下，還原後重新列出
            await transaction.RollbackAsync(token);
            displaced = await DisplacedAsync(plan, existingLinks, storedPages, token);
            if (displaced.Length == 0)
            {
                throw;
            }
            return InUse(displaced);
        }

        database.ChangeTracker.Clear();
        updates.DisconnectVisitors();
        return OperationResult.Completed(await ReadAsync(null, token));
    }

    private static OperationResult InUse(DisplacedEquipment[] displaced) =>
        OperationResult.ConflictBecause("inUse", "仍有設備使用中，請先移動或刪除設備。", equipment: displaced);

    /// <summary>讀出回傳給前端的案場配置。</summary>
    private async Task<object> ReadAsync(string[]? only, CancellationToken token, bool visitor = false)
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
            subsystems = SubsystemCatalog.Ids.Select((id, index) => (id, index))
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

    /// <summary>
    /// 只比對與已儲存設定的差異（規則同前端 placed-equipment.ts），原本就不符的設備不會擋住其他變更。
    /// </summary>
    private async Task<DisplacedEquipment[]> DisplacedAsync(SiteConfigurationRules.Plan plan, List<SiteSubsystemPage> existingLinks,
        List<SitePage> storedPages, CancellationToken token)
    {
        HashSet<string> enabled = [.. await database.Set<SiteSubsystem>().AsNoTracking()
            .Where(item => item.Enabled).Select(item => item.Id).ToListAsync(token)];
        enabled.ExceptWith(plan.Subsystems.Where(item => item.Enabled).Select(item => item.Id));
        HashSet<(string, Guid)> unlinked = [.. existingLinks.Select(link => (link.SubsystemId, link.PageId))];
        unlinked.ExceptWith(plan.Links.Select(link => (link.SubsystemId, link.PageId)));

        Dictionary<Guid, (int Order, string Name)> pages = storedPages
            .ToDictionary(page => page.Id, page => (page.SortOrder, page.Name));
        IReadOnlyList<SiteEquipment> placed = await equipmentSource.ListAsync(token);
        return [.. placed
            .Select(item => (Item: item, Reason: enabled.Contains(item.SubsystemId) ? "subsystem"
                : item.PageId is Guid page && unlinked.Contains((item.SubsystemId, page)) ? "floor"
                : null))
            .Where(entry => entry.Reason is not null)
            .OrderBy(entry => Array.IndexOf(SubsystemCatalog.Ids, entry.Item.SubsystemId))
            .ThenBy(entry => entry.Item.PageId is Guid page ? pages[page].Order : -1)
            .ThenBy(entry => entry.Item.Name, StringComparer.Ordinal)
            .Select(entry => new DisplacedEquipment(entry.Item.Id, entry.Item.Name, entry.Item.SubsystemId,
                SubsystemCatalog.NameOf(entry.Item.SubsystemId), entry.Item.PageId,
                entry.Item.PageId is Guid page ? pages[page].Name : null, entry.Reason!))];
    }

    /// <summary>這次儲存會取消使用、且已有圖控版面的子系統頁面。</summary>
    private async Task<RemovedLayout[]> RemovedLayoutsAsync(SiteConfigurationRules.Plan plan, List<SitePage> storedPages, CancellationToken token)
    {
        HashSet<(string, Guid)> wanted = [.. plan.Links.Select(link => (link.SubsystemId, link.PageId))];
        Dictionary<Guid, (int Order, string Name)> pages = storedPages
            .ToDictionary(page => page.Id, page => (page.SortOrder, page.Name));
        SiteLayoutChange change = new(plan.Pages.Select(page => page.Id).ToHashSet(), wanted);
        List<SiteLayout> removed = [];
        foreach (ISiteLayoutSource source in layoutSources)
        {
            removed.AddRange(await source.RemovedByAsync(change, token));
        }
        return [.. removed.Distinct()
            .OrderBy(page => Array.IndexOf(SubsystemCatalog.Ids, page.SubsystemId)).ThenBy(page => pages[page.PageId].Order)
            .Select(page => new RemovedLayout(page.SubsystemId, SubsystemCatalog.NameOf(page.SubsystemId), page.PageId,
                pages[page.PageId].Name))];
    }

    /// <summary>寫入整份案場配置；交易由呼叫端管理。</summary>
    private async Task ReplaceAsync(SiteConfigurationRules.Plan plan, List<SiteSubsystemPage> existingLinks, CancellationToken token)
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
        foreach (string id in SubsystemCatalog.Ids)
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
    private async Task RemoveStalePlansAsync(CancellationToken token)
    {
        DateTimeOffset cutoff = clock.GetUtcNow().AddDays(-1);
        IQueryable<SitePlan> stale = database.Set<SitePlan>()
            .Where(plan => plan.CreatedAt < cutoff && !database.Set<SitePage>().Any(page => page.PlanId == plan.Id));
        foreach (ISitePlanUsage usage in planUsages)
        {
            IQueryable<Guid> used = usage.UsedPlanIds();
            stale = stale.Where(plan => !used.Any(id => id == plan.Id));
        }
        await stale.ExecuteDeleteAsync(token);
    }
}

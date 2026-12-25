using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Npgsql;
using Scada.Server.Database;
using Scada.Server.Modules.Cameras;
using Scada.Server.Modules.ConfigVersions;
using Scada.Server.Modules.Graphics;
using Scada.Server.Modules.Realtime;

namespace Scada.Server.Modules.Site;

/// <summary>案場頁面與子系統配置的讀取與整份替換。</summary>
internal sealed class SiteConfigurationService(ScadaDbContext database, TimeProvider clock,
    ISiteEquipmentSource equipment, IRealtimeUpdates updates)
{
    /// <summary>合法子系統代碼，順序與前端 preview-subsystems.ts 一致。</summary>
    public static readonly string[] SubsystemIds =
    [
        "hvac", "power", "energy", "lighting", "intercom", "ventilation", "water", "safety", "fire", "parking",
        "elevator", "surveillance", "access"
    ];

    /// <summary>子系統中文名稱，與前端 preview-subsystems.ts 一致，供錯誤訊息使用。</summary>
    private static readonly Dictionary<string, string> SubsystemNames = new()
    {
        ["hvac"] = "空調",
        ["power"] = "電力",
        ["energy"] = "能源管理",
        ["lighting"] = "照明",
        ["intercom"] = "對講機",
        ["ventilation"] = "送排風",
        ["water"] = "給排水",
        ["safety"] = "安全",
        ["fire"] = "消防",
        ["parking"] = "停管",
        ["elevator"] = "電梯",
        ["surveillance"] = "監視",
        ["access"] = "門禁"
    };

    /// <summary>子系統的中文名稱；代碼已不存在時回傳代碼本身。</summary>
    internal static string SubsystemNameOf(string subsystemId) => SubsystemNames.GetValueOrDefault(subsystemId, subsystemId);

    /// <summary>不使用頁面的子系統：能源管理以卡片顯示電表與水表，啟用時不需配置頁面。</summary>
    private static readonly string[] WithoutPages = ["energy"];

    /// <summary>子系統是否使用頁面；能源管理以卡片顯示，設備不指定頁面。</summary>
    internal static bool UsesPages(string subsystemId) => !WithoutPages.Contains(subsystemId);

    /// <summary>有自己畫面、不在平面圖放設備標記的子系統，與前端 equipment-pages.ts 一致。</summary>
    private static readonly string[] OwnScreens = ["lighting", "surveillance", "energy", "elevator"];

    /// <summary>子系統的平面圖頁能否另外放置設備與點位。</summary>
    internal static bool HasEquipmentPlan(string subsystemId) => !OwnScreens.Contains(subsystemId);

    private const int MaxPages = 1000;
    private const int MaxNameLength = 64;

    internal sealed record PageInput(Guid? Id, string? Name, Guid? PlanId = null, string? Kind = null);
    internal sealed record SubsystemInput(string? Id, bool? Enabled, Guid[]? PageIds);
    /// <summary><c>RemoveLayouts</c> 為 true 表示使用者已確認刪除取消使用頁面的圖控版面。</summary>
    internal sealed record Edit(int? Revision, PageInput[]? Pages, SubsystemInput[]? Subsystems,
        bool? RemoveLayouts = null);
    internal sealed record Error(string Target, string? Id, string Code, string[]? Subsystems = null);

    /// <summary>因這次變更失去子系統或頁面的設備；Reason 為 subsystem（停用子系統）或 floor（取消頁面）。</summary>
    private sealed record RemovedLayout(string SubsystemId, string SubsystemName, Guid PageId, string PageName);
    private sealed record DisplacedEquipment(Guid Id, string Name, string SubsystemId, string SubsystemName,
        Guid? PageId, string? PageName, string Reason);

    private sealed record Plan(SitePage[] Pages, SiteSubsystem[] Subsystems, SiteSubsystemPage[] Links, List<string> Order);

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
            .SqlQuery<int>($"SELECT revision AS \"Value\" FROM site_configuration WHERE singleton FOR UPDATE")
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
        ValidationFailure failure = Validate(pages, subsystems, existingPages, knownPlans);
        if (failure.HasErrors)
        {
            return OperationResult.Rejected(failure);
        }

        Plan plan = ToPlan(pages, subsystems);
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

    /// <summary>
    /// 只比對與已儲存設定的差異（規則同前端 placed-equipment.ts），原本就不符的設備不會擋住其他變更。
    /// </summary>
    private async Task<DisplacedEquipment[]> DisplacedAsync(Plan plan, List<SiteSubsystemPage> existingLinks,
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
            .OrderBy(entry => Array.IndexOf(SubsystemIds, entry.Item.SubsystemId))
            .ThenBy(entry => entry.Item.PageId is Guid page ? pages[page].Order : -1)
            .ThenBy(entry => entry.Item.Name, StringComparer.Ordinal)
            .Select(entry => new DisplacedEquipment(entry.Item.Id, entry.Item.Name, entry.Item.SubsystemId,
                SubsystemNameOf(entry.Item.SubsystemId), entry.Item.PageId,
                entry.Item.PageId is Guid page ? pages[page].Name : null, entry.Reason!))];
    }

    /// <summary>這次儲存會取消使用、且已有圖控版面的子系統頁面。</summary>
    private async Task<RemovedLayout[]> RemovedLayoutsAsync(Plan plan, List<SitePage> storedPages, CancellationToken token)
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
            .OrderBy(page => Array.IndexOf(SubsystemIds, page.SubsystemId)).ThenBy(page => pages[page.PageId].Order)
            .Select(page => new RemovedLayout(page.SubsystemId, SubsystemNameOf(page.SubsystemId), page.PageId,
                pages[page.PageId].Name))];
    }

    private static OperationResult InUse(DisplacedEquipment[] displaced) =>
        OperationResult.ConflictBecause("inUse", "仍有設備使用中，請先移動或刪除設備。", equipment: displaced);

    private static ValidationFailure Validate(PageInput[] pages, SubsystemInput[] subsystems,
        Dictionary<Guid, SitePage> existingPages, HashSet<Guid> knownPlans)
    {
        ValidationFailure failure = new();
        List<Error> details = [];
        void Reject(string path, string message, Error error)
        {
            failure.Add(path, message);
            details.Add(error);
        }

        HashSet<Guid> pageIds = [];
        ILookup<string, int> byName = pages.Select((page, index) => (Name: page.Name?.Trim() ?? "", index))
            .Where(item => item.Name.Length is > 0 and <= MaxNameLength)
            .ToLookup(item => item.Name.ToLowerInvariant(), item => item.index);
        for (int index = 0; index < pages.Length; index++)
        {
            PageInput page = pages[index];
            string id = page.Id!.Value.ToString();
            string name = page.Name?.Trim() ?? "";
            if (!pageIds.Add(page.Id.Value))
            {
                Reject($"pages[{index}].id", "頁面識別碼重複", new Error("page", id, "duplicateId"));
            }
            if (page.PlanId is { } planId && !knownPlans.Contains(planId))
            {
                Reject($"pages[{index}].planId", "平面圖不存在，請重新上傳", new Error("page", id, "unknownPlan"));
            }
            string kind = page.Kind ?? SitePage.Plan;
            if (kind is not (SitePage.Plan or SitePage.Board))
            {
                Reject($"pages[{index}].kind", "頁面類型只能是平面圖或點位總表", new Error("page", id, "invalidKind"));
            }
            else if (existingPages.TryGetValue(page.Id.Value, out SitePage? stored) && stored.Kind != kind)
            {
                Reject($"pages[{index}].kind", "頁面類型建立後不可變更", new Error("page", id, "kindChanged"));
            }
            else if (kind == SitePage.Board && page.PlanId is not null)
            {
                Reject($"pages[{index}].planId", "點位總表不能設定平面圖", new Error("page", id, "boardPlan"));
            }
            if (name.Length == 0)
            {
                Reject($"pages[{index}].name", "頁面名稱不可空白", new Error("page", id, "blank"));
            }
            else if (name.Length > MaxNameLength)
            {
                Reject($"pages[{index}].name", $"頁面名稱不可超過 {MaxNameLength} 字", new Error("page", id, "tooLong"));
            }
            else if (byName[name.ToLowerInvariant()].Count() > 1)
            {
                Reject($"pages[{index}].name", "頁面名稱重複", new Error("page", id, "duplicate"));
            }
        }

        Dictionary<Guid, List<string>> removedInUse = [];
        HashSet<string> seen = [];
        for (int index = 0; index < subsystems.Length; index++)
        {
            SubsystemInput subsystem = subsystems[index];
            string? id = subsystem.Id;
            if (id is null || !SubsystemIds.Contains(id))
            {
                Reject($"subsystems[{index}].id", "沒有這個子系統", new Error("subsystem", id, "unknownSubsystem"));
                continue;
            }
            if (!seen.Add(id))
            {
                Reject($"subsystems[{index}].id", $"子系統「{SubsystemNames[id]}」重複",
                    new Error("subsystem", id, "duplicateSubsystem"));
            }
            if (subsystem.Enabled == true && subsystem.PageIds!.Length == 0 && !WithoutPages.Contains(id))
            {
                Reject($"subsystems[{index}].pageIds", $"已啟用的子系統「{SubsystemNames[id]}」至少要配置一個頁面",
                    new Error("subsystem", id, "noPages"));
            }
            foreach (Guid pageId in subsystem.PageIds!.Distinct().Where(pageId => !pageIds.Contains(pageId)))
            {
                if (existingPages.TryGetValue(pageId, out SitePage? removed))
                {
                    removedInUse.TryAdd(pageId, []);
                    removedInUse[pageId].Add(id);
                    failure.Add($"subsystems[{index}].pageIds",
                        $"頁面「{removed.Name}」已從清單刪除，但子系統「{SubsystemNames[id]}」仍配置此頁面");
                }
                else
                {
                    Reject($"subsystems[{index}].pageIds", "配置的頁面不存在", new Error("subsystem", id, "unknownPage"));
                }
            }
        }

        details.AddRange(removedInUse.Select(item => new Error("page", item.Key.ToString(), "inUse",
            [.. SubsystemIds.Where(item.Value.Contains)])));
        failure.Details = details;
        return failure;
    }

    private static Plan ToPlan(PageInput[] pages, SubsystemInput[] subsystems)
    {
        SitePage[] sitePages = [.. pages.Select((page, index) => new SitePage(page.Id!.Value, page.Name!.Trim(), index, page.PlanId,
            page.Kind ?? SitePage.Plan))];
        // 順序依請求中的排列；沒有列出的子系統依預設順序接在後面。
        string[] order = [.. subsystems.Select(item => item.Id!).Distinct().Concat(SubsystemIds).Distinct()];
        SiteSubsystem[] siteSubsystems = [.. subsystems.GroupBy(item => item.Id!).Select(group => group.First())
            .Select(item => new SiteSubsystem(item.Id!, item.Enabled!.Value, Array.IndexOf(order, item.Id)))];
        SiteSubsystemPage[] links = [.. subsystems.SelectMany(item => item.PageIds!.Distinct()
            .Select(pageId => new SiteSubsystemPage(item.Id!, pageId)))];
        return new Plan(sitePages, siteSubsystems, links, [.. order]);
    }

    private async Task ReplaceAsync(Plan plan, List<SiteSubsystemPage> existingLinks, CancellationToken token)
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
        foreach (string id in SubsystemIds)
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
        await database.Set<SitePlan>()
            .Where(plan => plan.CreatedAt < cutoff && !database.Set<SitePage>().Any(page => page.PlanId == plan.Id)
                && !database.Set<ConfigVersionPlan>().Any(used => used.PlanId == plan.Id))
            .ExecuteDeleteAsync(token);
    }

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
            subsystems = SubsystemIds.Select((id, index) => (id, index))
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

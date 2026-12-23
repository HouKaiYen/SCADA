using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Npgsql;
using Scada.Server.Database;

namespace Scada.Server.Modules.Site;

/// <summary>案場頁面與子系統配置的讀取與整份替換。</summary>
internal sealed class SiteConfigurationService(ScadaDbContext database, TimeProvider clock)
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

    private const int MaxPages = 1000;
    private const int MaxNameLength = 64;

    internal sealed record PageInput(Guid? Id, string? Name, Guid? PlanId = null);
    internal sealed record SubsystemInput(string? Id, bool? Enabled, Guid[]? PageIds);
    internal sealed record Edit(int? Revision, PageInput[]? Pages, SubsystemInput[]? Subsystems);
    internal sealed record Error(string Target, string? Id, string Code, string[]? Subsystems = null);

    private sealed record Plan(SitePage[] Pages, SiteSubsystem[] Subsystems, SiteSubsystemPage[] Links, List<string> Order);

    public async Task<OperationResult> GetAsync(CancellationToken token) =>
        OperationResult.Completed(await ReadAsync(token));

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
        Dictionary<Guid, string> existingPages = await database.Set<SitePage>().AsNoTracking()
            .ToDictionaryAsync(page => page.Id, page => page.Name, token);
        HashSet<Guid> knownPlans = [.. await database.Set<SitePlan>().Select(plan => plan.Id).ToListAsync(token)];
        ValidationFailure failure = Validate(pages, subsystems, existingPages, knownPlans);
        if (failure.HasErrors)
        {
            return OperationResult.Rejected(failure);
        }

        Plan plan = ToPlan(pages, subsystems);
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
            // 子系統頁面仍有設備時由資料庫拒絕；列出受影響設備屬於任務 3.2a。
            ValidationFailure inUse = new() { Details = new[] { new Error("configuration", null, "inUse") } };
            inUse.Add("", "取消配置的子系統頁面仍有設備，請先移動或刪除設備");
            return OperationResult.Rejected(inUse);
        }

        database.ChangeTracker.Clear();
        return OperationResult.Completed(await ReadAsync(token));
    }

    private static ValidationFailure Validate(PageInput[] pages, SubsystemInput[] subsystems,
        Dictionary<Guid, string> existingPages, HashSet<Guid> knownPlans)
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
                if (existingPages.TryGetValue(pageId, out string? removed))
                {
                    removedInUse.TryAdd(pageId, []);
                    removedInUse[pageId].Add(id);
                    failure.Add($"subsystems[{index}].pageIds",
                        $"頁面「{removed}」已從清單刪除，但子系統「{SubsystemNames[id]}」仍配置此頁面");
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
        SitePage[] sitePages = [.. pages.Select((page, index) => new SitePage(page.Id!.Value, page.Name!.Trim(), index, page.PlanId))];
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
                database.Entry(row).CurrentValues.SetValues(desired);
            }
        }
        await database.SaveChangesAsync(token);

        HashSet<SiteSubsystemPage> kept = [.. existingLinks.Where(wanted.Contains)];
        database.AddRange(plan.Links.Where(link => !kept.Contains(link)));
        await database.SaveChangesAsync(token);
    }

    /// <summary>清除沒有頁面使用且上傳超過一天的圖檔；剛上傳、尚未儲存的圖不受影響。</summary>
    private async Task RemoveStalePlansAsync(CancellationToken token)
    {
        DateTimeOffset cutoff = clock.GetUtcNow().AddDays(-1);
        await database.Set<SitePlan>()
            .Where(plan => plan.CreatedAt < cutoff && !database.Set<SitePage>().Any(page => page.PlanId == plan.Id))
            .ExecuteDeleteAsync(token);
    }

    private async Task<object> ReadAsync(CancellationToken token)
    {
        int revision = await database.Set<SiteConfiguration>().AsNoTracking().Select(item => item.Revision)
            .SingleAsync(token);
        List<SitePage> pages = await database.Set<SitePage>().AsNoTracking().OrderBy(page => page.SortOrder)
            .ToListAsync(token);
        Dictionary<string, SiteSubsystem> stored = await database.Set<SiteSubsystem>().AsNoTracking()
            .ToDictionaryAsync(item => item.Id, token);
        Dictionary<Guid, int> order = pages.Select((page, index) => (page.Id, index)).ToDictionary();
        ILookup<string, Guid> links = (await database.Set<SiteSubsystemPage>().AsNoTracking().ToListAsync(token))
            .ToLookup(link => link.SubsystemId, link => link.PageId);
        Guid[] planIds = [.. pages.Where(page => page.PlanId is not null).Select(page => page.PlanId!.Value).Distinct()];
        var plans = (await database.Set<SitePlan>().AsNoTracking().Where(plan => planIds.Contains(plan.Id))
            .Select(plan => new { plan.Id, plan.Name, plan.Width, plan.Height }).ToListAsync(token))
            .OrderBy(plan => Array.IndexOf(planIds, plan.Id)).ToList();
        return new
        {
            revision,
            plans,
            pages = pages.Select(page => new { page.Id, page.Name, page.PlanId }),
            // 尚未儲存過順序時依預設順序；已儲存者依 sort_order。
            subsystems = SubsystemIds.Select((id, index) => (id, index))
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

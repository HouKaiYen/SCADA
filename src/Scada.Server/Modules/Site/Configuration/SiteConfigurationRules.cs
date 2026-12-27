namespace Scada.Server.Modules.Site.Configuration;

/// <summary>案場配置的填寫規則，以及把填寫內容轉成要儲存的配置。</summary>
internal static class SiteConfigurationRules
{
    private const int MaxNameLength = 64;

    internal sealed record Error(string Target, string? Id, string Code, string[]? Subsystems = null);

    internal sealed record Plan(SitePage[] Pages, SiteSubsystem[] Subsystems, SiteSubsystemPage[] Links, List<string> Order);

    public static ValidationFailure Validate(SiteConfigurationService.PageInput[] pages,
        SiteConfigurationService.SubsystemInput[] subsystems,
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
            SiteConfigurationService.PageInput page = pages[index];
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
            SiteConfigurationService.SubsystemInput subsystem = subsystems[index];
            string? id = subsystem.Id;
            if (id is null || !SiteConfigurationService.SubsystemIds.Contains(id))
            {
                Reject($"subsystems[{index}].id", "沒有這個子系統", new Error("subsystem", id, "unknownSubsystem"));
                continue;
            }
            if (!seen.Add(id))
            {
                Reject($"subsystems[{index}].id", $"子系統「{SiteConfigurationService.SubsystemNames[id]}」重複",
                    new Error("subsystem", id, "duplicateSubsystem"));
            }
            if (subsystem.Enabled == true && subsystem.PageIds!.Length == 0 && !SiteConfigurationService.WithoutPages.Contains(id))
            {
                Reject($"subsystems[{index}].pageIds", $"已啟用的子系統「{SiteConfigurationService.SubsystemNames[id]}」至少要配置一個頁面",
                    new Error("subsystem", id, "noPages"));
            }
            foreach (Guid pageId in subsystem.PageIds!.Distinct().Where(pageId => !pageIds.Contains(pageId)))
            {
                if (existingPages.TryGetValue(pageId, out SitePage? removed))
                {
                    removedInUse.TryAdd(pageId, []);
                    removedInUse[pageId].Add(id);
                    failure.Add($"subsystems[{index}].pageIds",
                        $"頁面「{removed.Name}」已從清單刪除，但子系統「{SiteConfigurationService.SubsystemNames[id]}」仍配置此頁面");
                }
                else
                {
                    Reject($"subsystems[{index}].pageIds", "配置的頁面不存在", new Error("subsystem", id, "unknownPage"));
                }
            }
        }

        details.AddRange(removedInUse.Select(item => new Error("page", item.Key.ToString(), "inUse",
            [.. SiteConfigurationService.SubsystemIds.Where(item.Value.Contains)])));
        failure.Details = details;
        return failure;
    }

    public static Plan ToPlan(SiteConfigurationService.PageInput[] pages,
        SiteConfigurationService.SubsystemInput[] subsystems)
    {
        SitePage[] sitePages = [.. pages.Select((page, index) => new SitePage(page.Id!.Value, page.Name!.Trim(), index, page.PlanId,
            page.Kind ?? SitePage.Plan))];
        // 順序依請求中的排列；沒有列出的子系統依預設順序接在後面。
        string[] order = [.. subsystems.Select(item => item.Id!).Distinct().Concat(SiteConfigurationService.SubsystemIds).Distinct()];
        SiteSubsystem[] siteSubsystems = [.. subsystems.GroupBy(item => item.Id!).Select(group => group.First())
            .Select(item => new SiteSubsystem(item.Id!, item.Enabled!.Value, Array.IndexOf(order, item.Id)))];
        SiteSubsystemPage[] links = [.. subsystems.SelectMany(item => item.PageIds!.Distinct()
            .Select(pageId => new SiteSubsystemPage(item.Id!, pageId)))];
        return new Plan(sitePages, siteSubsystems, links, [.. order]);
    }
}

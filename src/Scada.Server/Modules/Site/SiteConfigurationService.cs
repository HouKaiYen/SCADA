using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Npgsql;
using Scada.Server.Database;
using Scada.Server.Modules.Realtime;

using Scada.Server.Modules.Site.Configuration;

namespace Scada.Server.Modules.Site;

/// <summary>案場頁面與子系統配置的讀取與整份替換。</summary>
internal sealed class SiteConfigurationService(ScadaDbContext database, SiteConfigurationReader reader,
    SiteChangeImpactReader impact, SiteConfigurationStore store, IRealtimeUpdates updates)
{
    /// <summary>合法子系統代碼，順序與前端 preview-subsystems.ts 一致。</summary>
    public static readonly string[] SubsystemIds =
    [
        "hvac", "power", "energy", "lighting", "intercom", "ventilation", "water", "safety", "fire", "parking",
        "elevator", "surveillance", "access"
    ];

    /// <summary>子系統中文名稱，與前端 preview-subsystems.ts 一致，供錯誤訊息使用。</summary>
    internal static readonly Dictionary<string, string> SubsystemNames = new()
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
    internal static readonly string[] WithoutPages = ["energy"];

    /// <summary>子系統是否使用頁面；能源管理以卡片顯示，設備不指定頁面。</summary>
    internal static bool UsesPages(string subsystemId) => !WithoutPages.Contains(subsystemId);

    /// <summary>有自己畫面、不在平面圖放設備標記的子系統，與前端 equipment-pages.ts 一致。</summary>
    private static readonly string[] OwnScreens = ["lighting", "surveillance", "energy", "elevator"];

    /// <summary>子系統的平面圖頁能否另外放置設備與點位。</summary>
    internal static bool HasEquipmentPlan(string subsystemId) => !OwnScreens.Contains(subsystemId);

    private const int MaxPages = 1000;

    internal sealed record PageInput(Guid? Id, string? Name, Guid? PlanId = null, string? Kind = null);
    internal sealed record SubsystemInput(string? Id, bool? Enabled, Guid[]? PageIds);
    /// <summary><c>RemoveLayouts</c> 為 true 表示使用者已確認刪除取消使用頁面的圖控版面。</summary>
    internal sealed record Edit(int? Revision, PageInput[]? Pages, SubsystemInput[]? Subsystems,
        bool? RemoveLayouts = null);

    /// <summary><paramref name="only"/> 有值時（訪客與非工程人員）只回這些子系統、它們的頁面與平面圖。</summary>
    public async Task<OperationResult> GetAsync(string[]? only, bool visitor, CancellationToken token) =>
        OperationResult.Completed(await reader.ReadAsync(only, token, visitor));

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
        ValidationFailure failure = SiteConfigurationRules.Validate(pages, subsystems, existingPages, knownPlans);
        if (failure.HasErrors)
        {
            return OperationResult.Rejected(failure);
        }

        SiteConfigurationRules.Plan plan = SiteConfigurationRules.ToPlan(pages, subsystems);
        SiteChangeImpactReader.DisplacedEquipment[] displaced = await impact.DisplacedAsync(plan, existingLinks, storedPages, token);
        if (displaced.Length > 0)
        {
            return InUse(displaced);
        }

        if (input.RemoveLayouts != true)
        {
            SiteChangeImpactReader.RemovedLayout[] layouts = await impact.RemovedLayoutsAsync(plan, storedPages, token);
            if (layouts.Length > 0)
            {
                return OperationResult.ConflictBecause("layoutsInUse", "有圖控版面會一併刪除，請確認後再儲存。",
                    layouts: layouts);
            }
        }

        try
        {
            await store.ReplaceAsync(plan, existingLinks, token);
            await store.RemoveStalePlansAsync(token);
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
            displaced = await impact.DisplacedAsync(plan, existingLinks, storedPages, token);
            if (displaced.Length == 0)
            {
                throw;
            }
            return InUse(displaced);
        }

        database.ChangeTracker.Clear();
        updates.DisconnectVisitors();
        return OperationResult.Completed(await reader.ReadAsync(null, token));
    }

    private static OperationResult InUse(SiteChangeImpactReader.DisplacedEquipment[] displaced) =>
        OperationResult.ConflictBecause("inUse", "仍有設備使用中，請先移動或刪除設備。", equipment: displaced);
}

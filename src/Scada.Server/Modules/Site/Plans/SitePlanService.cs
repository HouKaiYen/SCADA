using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;

namespace Scada.Server.Modules.Site.Plans;

/// <summary>頁面平面圖的上傳與讀取；圖與頁面的對應隨案場配置儲存。</summary>
internal sealed class SitePlanService(ScadaDbContext database, TimeProvider clock)
{
    public async Task<OperationResult> UploadAsync(
        string? fileName, long length, Stream stream, CancellationToken token)
    {
        ValidationFailure failure = new();
        string name = Path.GetFileName(fileName ?? "").Trim();
        if (length == 0)
        {
            failure.Add("file", "請選擇圖檔");
        }
        else if (length > PlanImage.MaxBytes)
        {
            failure.Add("file", "圖檔超過 20 MB，請先縮小。");
        }

        byte[] content = [];
        (string MediaType, int Width, int Height)? image = null;
        if (!failure.HasErrors)
        {
            content = new byte[length];
            await stream.ReadExactlyAsync(content, token);
            image = PlanImage.Read(content);
        }

        if (!failure.HasErrors && image is null)
        {
            failure.Add("file", "只支援 PNG、JPG 圖檔，檔案也可能已損壞；CAD 圖或 PDF 請先轉成圖片。");
        }

        if (failure.HasErrors || image is not { } read)
        {
            return OperationResult.Rejected(failure);
        }

        SitePlan plan = new(Guid.NewGuid(), name.Length is > 0 and <= 255 ? name : "plan", read.MediaType,
            read.Width, read.Height, content, clock.GetUtcNow());
        database.Add(plan);
        await database.SaveChangesAsync(token);
        database.ChangeTracker.Clear();
        return OperationResult.Created(new { plan.Id, plan.Name, plan.Width, plan.Height });
    }

    /// <summary>
    /// 在查看範圍內讀取平面圖；不存在或不可查看都回傳 null。visible 為 null 代表不限子系統。
    /// 訪客只能看開放子系統用到的圖；登入帳號另外可看尚未掛上任何子系統的圖。
    /// </summary>
    public async Task<SitePlan?> FindVisibleAsync(Guid id, string[]? visible, bool visitor, CancellationToken token)
    {
        bool hidden = visible is not null && (visitor
            ? !await IsUsedByAsync(id, visible, token)
            : await IsHiddenFromAsync(id, visible, token));
        return hidden ? null : await FindAsync(id, token);
    }

    /// <summary>是否有這些子系統的頁面使用這張圖。</summary>
    private Task<bool> IsUsedByAsync(Guid id, string[] subsystems, CancellationToken token) =>
        database.Set<SitePage>().AnyAsync(page => page.PlanId == id && database.Set<SiteSubsystemPage>()
            .Any(link => link.PageId == page.Id && subsystems.Contains(link.SubsystemId)), token);

    /// <summary>這張平面圖已掛在子系統頁面上，但其中沒有任何一個在可查看範圍內。尚未掛上的圖不屬於任何子系統。</summary>
    private async Task<bool> IsHiddenFromAsync(Guid id, string[] subsystems, CancellationToken token)
    {
        string[] users = await database.Set<SitePage>().Where(page => page.PlanId == id)
            .Join(database.Set<SiteSubsystemPage>(), page => page.Id, link => link.PageId, (_, link) => link.SubsystemId)
            .ToArrayAsync(token);
        return users.Length > 0 && !users.Intersect(subsystems).Any();
    }

    private Task<SitePlan?> FindAsync(Guid id, CancellationToken token) =>
        database.Set<SitePlan>().AsNoTracking().SingleOrDefaultAsync(plan => plan.Id == id, token);
}

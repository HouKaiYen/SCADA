namespace Scada.Server.Modules.Site;

internal sealed record SitePage(Guid Id, string Name, int SortOrder, Guid? PlanId = null, string Kind = SitePage.Plan)
{
    /// <summary>平面圖頁。</summary>
    public const string Plan = "plan";

    /// <summary>點位總表：沒有平面圖，不能作為設備的所在頁面。</summary>
    public const string Board = "board";
}

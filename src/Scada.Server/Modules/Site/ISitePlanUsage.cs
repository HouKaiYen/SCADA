namespace Scada.Server.Modules.Site;

/// <summary>頁面以外仍在使用平面圖的模組；清除舊圖檔時保留。</summary>
internal interface ISitePlanUsage
{
    /// <summary>使用中的平面圖識別碼；併入同一次刪除查詢。</summary>
    IQueryable<Guid> UsedPlanIds();
}

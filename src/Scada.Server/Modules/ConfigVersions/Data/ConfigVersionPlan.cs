namespace Scada.Server.Modules.ConfigVersions;

/// <summary>版本用到的平面圖。圖檔上傳後不會改變，版本不另存內容，只確保圖檔保留到版本刪除。</summary>
internal sealed record ConfigVersionPlan(Guid VersionId, Guid PlanId);

using Scada.Server.Deployment;

namespace Scada.Server.Modules.Accounts;

/// <summary>授權判斷需要的案場子系統、頁面與公開查看設定，由案場模組提供。</summary>
internal interface ISiteViewingScope
{
    bool IsSubsystem(string subsystemId);

    /// <summary>
    /// 這個來源目前可免登入查看的子系統（已啟用且開放）。直接連入須屬於內部網段，經對外入口須另外開放。
    /// </summary>
    Task<string[]> PublicSubsystemsAsync(RequestSource source, CancellationToken token);

    Task<bool> HasPageAsync(string subsystemId, Guid pageId, CancellationToken token);

    /// <summary>這些子系統的全部頁面。</summary>
    Task<List<(string SubsystemId, Guid PageId)>> PagesInAsync(string[] subsystems, CancellationToken token);
}

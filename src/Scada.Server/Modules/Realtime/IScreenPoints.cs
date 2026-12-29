using System.Security.Claims;

namespace Scada.Server.Modules.Realtime;

/// <summary>即時推送需要的畫面內容，由畫面模組提供。</summary>
internal interface IScreenPoints
{
    /// <summary>此使用者在畫面上可收到的點位；畫面不存在或無權查看時為 null。</summary>
    Task<IReadOnlySet<Guid>?> ResolveAsync(ClaimsPrincipal principal, string screen, CancellationToken token);

    /// <summary>是否只接受登入有效期間內的連線（工程診斷）。</summary>
    bool RequiresActiveSession(string screen);
}

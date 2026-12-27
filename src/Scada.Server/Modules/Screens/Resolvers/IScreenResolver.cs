using System.Security.Claims;

namespace Scada.Server.Modules.Screens.Resolvers;

/// <summary>一種監控畫面的點位解析：判斷帳號能否查看，並算出畫面目前包含的點位。</summary>
internal interface IScreenResolver
{
    /// <summary>此解析器負責的畫面識別（例如 <c>page:</c> 開頭）。</summary>
    bool Handles(string screen);

    Task<bool> CanViewAsync(ClaimsPrincipal principal, string screen, CancellationToken token);

    /// <summary>免登入訪客只能取得這些子系統的點位；null 表示不限制。</summary>
    Task<string[]?> VisitorScopeAsync(ClaimsPrincipal principal, CancellationToken token) => Task.FromResult<string[]?>(null);

    /// <summary>
    /// 畫面目前包含的點位；畫面不存在時回傳 null。結果依畫面與 <paramref name="only"/> 快取，不可依帳號而不同。
    /// </summary>
    Task<Guid[]?> PointsAsync(string screen, string[]? only, CancellationToken token);
}

/// <summary>由設備與點位組成、可讀取快照的畫面（子系統頁面、電表頁與水表頁）。</summary>
internal interface IContentScreenResolver : IScreenResolver
{
    /// <summary>畫面目前的內容；畫面不存在時回傳 null。<paramref name="only"/> 有值時（訪客）只含這些子系統。</summary>
    Task<PageContent?> ContentAsync(string screen, string[]? only, CancellationToken token);
}

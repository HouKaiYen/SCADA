using System.Security.Claims;

namespace Scada.Server.Modules.Screens;

/// <summary>一種監控畫面的點位解析：判斷帳號能否查看，並算出畫面目前包含的點位。</summary>
internal interface IScreenResolver
{
    /// <summary>此解析器負責的畫面識別（例如 <c>page:</c> 開頭）。</summary>
    bool Handles(string screen);

    Task<bool> CanViewAsync(ClaimsPrincipal principal, string screen, CancellationToken token);

    /// <summary>畫面目前包含的點位；畫面不存在時回傳 null。結果會被快取，不可依帳號而不同。</summary>
    Task<Guid[]?> PointsAsync(string screen, CancellationToken token);
}

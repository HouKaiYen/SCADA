using System.Net;
using System.Security.Claims;

namespace Scada.Server.Modules.Accounts.Visitors;

/// <summary>
/// 未登入訪客的身分：沒有帳號、角色與權限，只記下直接連線的來源位址。
/// 能看什麼由 <c>RoleAccess</c> 依目前的設定判斷，每次查詢與推送都重新判斷。
/// </summary>
internal static class VisitorPrincipal
{
    private const string AuthenticationType = "scada-visitor";
    private const string SourceClaim = "scada-visitor-source";

    public static ClaimsPrincipal Create(IPAddress source) =>
        new(new ClaimsIdentity([new Claim(SourceClaim, source.ToString())], AuthenticationType));

    public static bool Is(ClaimsPrincipal? principal) => principal?.Identity?.AuthenticationType == AuthenticationType;

    public static IPAddress? SourceOf(ClaimsPrincipal principal) =>
        Is(principal) && IPAddress.TryParse(principal.FindFirstValue(SourceClaim), out IPAddress? source) ? source : null;
}

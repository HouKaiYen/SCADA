using System.Net;
using System.Security.Claims;
using Scada.Server.Deployment;

namespace Scada.Server.Modules.Accounts.Visitors;

/// <summary>
/// 未登入訪客的身分：沒有帳號、角色與權限，只記下連線的來源。
/// 能看什麼由 <c>RoleAccess</c> 依目前的設定判斷，每次查詢與推送都重新判斷。
/// </summary>
internal static class VisitorPrincipal
{
    private const string AuthenticationType = "scada-visitor";
    private const string SourceClaim = "scada-visitor-source";
    private const string ExternalClaim = "scada-visitor-external";

    public static ClaimsPrincipal Create(RequestSource source) =>
        new(new ClaimsIdentity([new Claim(SourceClaim, source.Address.ToString()),
            new Claim(ExternalClaim, source.External.ToString())], AuthenticationType));

    public static bool Is(ClaimsPrincipal? principal) => principal?.Identity?.AuthenticationType == AuthenticationType;

    public static RequestSource? SourceOf(ClaimsPrincipal principal) =>
        Is(principal) && IPAddress.TryParse(principal.FindFirstValue(SourceClaim), out IPAddress? address)
            && bool.TryParse(principal.FindFirstValue(ExternalClaim), out bool external) ? new(address, external) : null;
}

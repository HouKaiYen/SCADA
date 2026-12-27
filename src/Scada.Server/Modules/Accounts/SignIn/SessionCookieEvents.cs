using System.Security.Claims;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;

namespace Scada.Server.Modules.Accounts.SignIn;

/// <summary>每個帶登入 Cookie 的請求都依目前的工作階段與帳號重新判斷身分；未登入與權限不足回狀態碼，不轉址。</summary>
internal sealed class SessionCookieEvents : CookieAuthenticationEvents
{
    private const string SessionExpiredKey = "scada-session-expired";

    public override async Task ValidatePrincipal(CookieValidatePrincipalContext context)
    {
        if (context.Principal is not { Identity: ClaimsIdentity { Name: string username } identity } principal)
        {
            context.RejectPrincipal();
            return;
        }
        AccountSessions sessions = context.HttpContext.RequestServices.GetRequiredService<AccountSessions>();
        SessionState state = sessions.StateOf(principal);
        // 僅供查看的工作階段在沒有標示的端點上等同未登入。
        if (state == SessionState.Ended || (state == SessionState.ViewOnly
            && context.HttpContext.GetEndpoint()?.Metadata.GetMetadata<AllowViewingAttribute>() is null))
        {
            context.HttpContext.Items[SessionExpiredKey] = sessions.IsPastExpiry(principal);
            context.RejectPrincipal();
            return;
        }
        IAccountStore accounts = context.HttpContext.RequestServices.GetRequiredService<IAccountStore>();
        StoredAccount? account = await accounts.FindAsync(username, context.HttpContext.RequestAborted);
        if (account is null || (principal.HasClaim(AccountsModule.InitialPasswordSession, "true") && !account.MustChange))
        {
            // 帳號被移除或初始密碼已更換：舊工作階段被伺服器撤銷，記錄原因。
            await sessions.EndAsync(principal,
                account is null ? "account-removed" : "initial-password-changed", context.HttpContext.RequestAborted);
            context.RejectPrincipal();
            return;
        }

        if (!principal.IsInRole(account.Role))
        {
            foreach (Claim claim in identity.FindAll(identity.RoleClaimType).ToArray())
            {
                identity.RemoveClaim(claim);
            }
            identity.AddClaim(new Claim(identity.RoleClaimType, account.Role));
        }
    }

    public override Task RedirectToLogin(RedirectContext<CookieAuthenticationOptions> context)
    {
        context.Response.StatusCode = StatusCodes.Status401Unauthorized;
        return context.HttpContext.Items[SessionExpiredKey] is true
            ? context.Response.WriteAsJsonAsync(new { code = AccountsModule.SessionExpiredCode })
            : Task.CompletedTask;
    }

    public override Task RedirectToAccessDenied(RedirectContext<CookieAuthenticationOptions> context)
    {
        context.Response.StatusCode = StatusCodes.Status403Forbidden;
        return Task.CompletedTask;
    }
}

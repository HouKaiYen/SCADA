using System.Security.Claims;
using Microsoft.AspNetCore.Authentication.Cookies;

namespace Scada.Server.Modules.Accounts.SignIn;

/// <summary>
/// 帳號密碼與工作階段之間的規則：登入時建立哪個身分，密碼變更後撤銷哪些工作階段。
/// 簽發與清除 Cookie 由呼叫端處理。
/// </summary>
internal sealed class AccountSignIn(AccountService accounts, AccountSessions sessions)
{
    /// <summary>
    /// 驗證帳號密碼並建立工作階段；驗證失敗時為 null。
    /// <paramref name="current"/> 是這個瀏覽器原本的身分。
    /// </summary>
    public async Task<ClaimsPrincipal?> LoginAsync(string? username, string? password, ClaimsPrincipal current,
        string? sourceIp, string? userAgent, CancellationToken cancellationToken)
    {
        AccountService.Login? account = await accounts.AuthenticateAsync(username, password, cancellationToken);
        if (account is null)
        {
            return null;
        }

        // 重新登入成功後，這個瀏覽器原本僅供查看的工作階段隨即結束。
        if (sessions.StateOf(current) == SessionState.ViewOnly)
        {
            await sessions.EndAsync(current, null, cancellationToken);
        }

        List<Claim> claims = [new(ClaimTypes.Name, account.Username), new(ClaimTypes.Role, account.Role),
            new(AccountSessions.ClaimType, sessions.Create(account.Username, sourceIp, userAgent)),
            sessions.ExpiryClaim()];
        if (account.MustChange)
        {
            claims.Add(new Claim(AccountsModule.InitialPasswordSession, "true"));
        }
        return PrincipalOf(claims);
    }

    /// <summary>
    /// 更換自己的密碼；未登入時只能更換初始管理員密碼。
    /// Renewed 有值時須以它重新簽發目前工作階段的 Cookie。
    /// </summary>
    public async Task<(AccountService.SaveResult Result, ClaimsPrincipal? Renewed)> ChangePasswordAsync(
        ClaimsPrincipal current, bool signedIn, string? currentPassword, string? newPassword, bool local,
        CancellationToken cancellationToken)
    {
        string username = signedIn ? current.Identity!.Name! : AccountService.DefaultAdmin;
        AccountService.SaveResult result = await accounts.ChangePasswordAsync(
            username, currentPassword, newPassword, local, !signedIn, cancellationToken);
        if (result != AccountService.SaveResult.Saved)
        {
            return (result, null);
        }

        // 初始管理員密碼更換後連同目前工作階段一起失效；其他帳號保留目前工作階段。
        bool initial = AccountService.IsInitialPassword(username, currentPassword!);
        await sessions.RevokeAccountAsync(username, initial ? "initial-password-changed" : "password-changed",
            cancellationToken, initial ? null : current);
        // 保留的工作階段要移除「以須換密碼的密碼登入」的標記
        return (result, initial
            ? null
            : PrincipalOf(current.Claims.Where(claim => claim.Type != AccountsModule.InitialPasswordSession)));
    }

    /// <summary>重設他人密碼，並結束該帳號的全部工作階段。</summary>
    public async Task<AccountService.SaveResult> ResetPasswordAsync(string username, string? actor, string? password,
        CancellationToken cancellationToken)
    {
        AccountService.SaveResult result = await accounts.ResetPasswordAsync(username, actor, password, cancellationToken);
        if (result == AccountService.SaveResult.Saved)
        {
            await sessions.RevokeAccountAsync(username.ToLowerInvariant(), "password-reset", cancellationToken);
        }
        return result;
    }

    private static ClaimsPrincipal PrincipalOf(IEnumerable<Claim> claims) =>
        new(new ClaimsIdentity(claims, CookieAuthenticationDefaults.AuthenticationScheme));
}

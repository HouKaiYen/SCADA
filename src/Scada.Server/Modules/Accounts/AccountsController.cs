using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using System.Net;
using Scada.Server.Modules.Audit;
using System.Security.Claims;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authorization;

namespace Scada.Server.Modules.Accounts;

[Controller]
[Route("api")]
internal sealed class AccountsController(AccountService accounts, IAuthorizationService authorization,
    AccountSessions sessions) : ControllerBase
{

    [HttpPost("sessions")]
    [AllowViewing] // 僅供查看時重新登入：需要知道舊工作階段才能結束它
    [AuditedOperation("session.create", "local-accounts")]
    [EnableRateLimiting(AccountsModule.CredentialRequests)]
    public async Task<IResult> LoginAsync([FromBody] Credentials input, CancellationToken cancellationToken)
    {
        // 稽核紀錄的執行者是使用者輸入的帳號（尚未驗證）；密碼不得進入稽核。
        HttpContext.Items[AuditRequestDetails.LoginNameKey] = input.Username;
        bool local = IsLocal(HttpContext);
        if (!Request.IsHttps && !local)
        {
            return Results.Unauthorized();
        }

        AccountService.Login? account = await accounts.AuthenticateAsync(input.Username, input.Password, cancellationToken);
        if (account is null)
        {
            return Results.Unauthorized();
        }

        // 重新登入成功後，這個瀏覽器原本僅供查看的工作階段隨即結束。
        if (sessions.StateOf(User) == SessionState.ViewOnly)
        {
            await sessions.EndAsync(User, null, cancellationToken);
        }

        List<Claim> claims = [new(ClaimTypes.Name, account.Username), new(ClaimTypes.Role, account.Role),
            new(AccountSessions.ClaimType, sessions.Create(account.Username,
                AuditRequestDetails.SourceIpOf(HttpContext), AuditRequestDetails.LimitUserAgent(Request.Headers.UserAgent.ToString()))),
            sessions.ExpiryClaim()];
        if (account.MustChange)
        {
            claims.Add(new Claim(AccountsModule.InitialPasswordSession, "true"));
        }
        ClaimsIdentity identity = new ClaimsIdentity(claims, CookieAuthenticationDefaults.AuthenticationScheme);
        await HttpContext.SignInAsync(new ClaimsPrincipal(identity));
        return Results.NoContent();
    }

    /// <summary>已登入者更換自己的密碼；未登入時只有主機本機可更換初始管理員密碼。</summary>
    [HttpPut("sessions/current/password")]
    [AuditedOperation("account.password-change", "local-accounts")]
    [EnableRateLimiting(AccountsModule.CredentialRequests)]
    public async Task<IResult> ChangePasswordAsync([FromBody] PasswordChange input, CancellationToken cancellationToken)
    {
        bool local = IsLocal(HttpContext);
        bool signedIn = sessions.IsActive(User);
        if (!signedIn && !local)
        {
            return Results.StatusCode(StatusCodes.Status403Forbidden);
        }

        string username = signedIn ? User.Identity!.Name! : AccountService.DefaultAdmin;
        AccountService.SaveResult result = await accounts.ChangePasswordAsync(
            username, input.CurrentPassword, input.NewPassword, local, !signedIn, cancellationToken);
        if (result == AccountService.SaveResult.Saved)
        {
            // 初始管理員密碼更換後連同目前工作階段一起失效；其他帳號保留目前工作階段。
            bool initial = AccountService.IsInitialPassword(username, input.CurrentPassword!);
            await sessions.RevokeAccountAsync(username, initial ? "initial-password-changed" : "password-changed",
                cancellationToken, initial ? null : User);
            if (!initial)
            {
                await KeepSignedInAsync();
            }
        }
        return MapSaveResult(result, StatusCodes.Status204NoContent);
    }

    [HttpPut("accounts/{username}/password")]
    [AuditedOperation("account.password-reset")]
    [Authorize(Roles = AccountsModule.Engineer)]
    public async Task<IResult> ResetPasswordAsync(
        string username, [FromBody] PasswordReset input, CancellationToken cancellationToken)
    {
        AccountService.SaveResult result = await accounts.ResetPasswordAsync(
            username, User.Identity?.Name, input.Password, cancellationToken);
        if (result == AccountService.SaveResult.Saved)
        {
            await sessions.RevokeAccountAsync(username.ToLowerInvariant(), "password-reset", cancellationToken);
        }
        return MapSaveResult(result, StatusCodes.Status204NoContent);
    }

    /// <summary>重新簽發目前工作階段的 Cookie，移除「以須換密碼的密碼登入」的標記。</summary>
    private Task KeepSignedInAsync()
    {
        ClaimsIdentity identity = new(User.Claims.Where(claim => claim.Type != AccountsModule.InitialPasswordSession),
            CookieAuthenticationDefaults.AuthenticationScheme);
        return HttpContext.SignInAsync(new ClaimsPrincipal(identity));
    }

    [HttpPost("accounts")]
    [AuditedOperation("account.create", "local-accounts")]
    [Authorize(Roles = AccountsModule.Engineer)]
    public async Task<IResult> CreateAccountAsync([FromBody] NewAccount input, CancellationToken cancellationToken)
    {
        AccountService.SaveResult result = await accounts.CreateAccountAsync(input.Username, input.Password, input.Role, cancellationToken);
        return MapSaveResult(result, StatusCodes.Status201Created);
    }

    [HttpGet("accounts")]
    [Authorize(Roles = AccountsModule.Engineer)]
    public async Task<IResult> ListAccountsAsync(CancellationToken cancellationToken)
    {
        return Results.Ok(await accounts.ListAccountsAsync(cancellationToken));
    }

    [HttpDelete("sessions/current")]
    [AuditedOperation("session.delete")]
    [Authorize]
    [AllowViewing]
    public async Task<IResult> LogoutAsync()
    {
        await sessions.EndAsync(User, null, HttpContext.RequestAborted);
        await HttpContext.SignOutAsync();
        return Results.NoContent();
    }

    [HttpGet("sessions/current")]
    [Authorize]
    [AllowViewing]
    public async Task<IResult> PermissionsAsync()
    {
        return Results.Ok(new
        {
            username = User.Identity?.Name,
            control = (await authorization.AuthorizeAsync(User, AccountsModule.Control)).Succeeded,
            import = (await authorization.AuthorizeAsync(User, AccountsModule.Import)).Succeeded,
            passwordChangeRecommended = User.HasClaim(AccountsModule.InitialPasswordSession, "true"),
            // control 與 import 是畫面提示用的角色能力；僅供查看時伺服器仍一律拒絕。
            viewOnly = !sessions.IsActive(User),
            // 無條件進位：畫面在倒數結束後再詢問一次時，登入一定已經到期。
            expiresInSeconds = (int)Math.Ceiling(sessions.Remaining(User).TotalSeconds)
        });
    }

    private static IResult MapSaveResult(AccountService.SaveResult result, int successStatus) => result switch
    {
        AccountService.SaveResult.Saved => Results.StatusCode(successStatus),
        AccountService.SaveResult.Invalid => Results.BadRequest(),
        AccountService.SaveResult.Unauthorized => Results.Unauthorized(),
        AccountService.SaveResult.Conflict => Results.Conflict(),
        AccountService.SaveResult.Forbidden => Results.StatusCode(StatusCodes.Status403Forbidden),
        AccountService.SaveResult.NotFound => Results.NotFound(),
        _ => throw new ArgumentOutOfRangeException(nameof(result))
    };

    private static bool IsLocal(HttpContext context) =>
        context.Connection.RemoteIpAddress is { } address && IPAddress.IsLoopback(address)
        && (context.Request.Host.Host.Equals("localhost", StringComparison.OrdinalIgnoreCase)
            || (IPAddress.TryParse(context.Request.Host.Host.Trim('[', ']'), out IPAddress? host) && IPAddress.IsLoopback(host)));

    internal sealed record Credentials(string? Username, string? Password);
    internal sealed record PasswordChange(string? CurrentPassword, string? NewPassword);
    internal sealed record PasswordReset(string? Password);
    internal sealed record NewAccount(string? Username, string? Password, string? Role);
}

using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Deployment;
using Scada.Server.Modules.Accounts.Roles;

namespace Scada.Server.Modules.Accounts.Visitors;

/// <summary>
/// 免登入查看的入口，不需登入。不符合訪客條件（外部、非內部網段、沒有開放的子系統）時不透露任何子系統。
/// </summary>
[Controller]
internal sealed class VisitorController(RoleAccess access, AccountSessions sessions) : ControllerBase
{
    internal sealed record VisitorAccess(string[] Subsystems);

    [HttpGet("api/visitor-access")]
    public async Task<IResult> GetAsync(CancellationToken token)
    {
        return Results.Ok(new VisitorAccess(await access.PublicSubsystemsAsync(RequestOrigin.DirectSource(HttpContext), token)));
    }

    /// <summary>
    /// 進入免登入查看：清除已失效的登入 Cookie（例如伺服器重新啟動前的登入），之後的請求才會視為訪客。
    /// 仍有效的登入照舊，不受影響。
    /// </summary>
    [HttpPost("api/visitor-sessions")]
    public async Task<IResult> CreateAsync(CancellationToken token)
    {
        if ((await access.PublicSubsystemsAsync(RequestOrigin.DirectSource(HttpContext), token)).Length == 0)
        {
            return Results.Unauthorized();
        }
        // 驗證 Cookie 時已拒絕的工作階段不會出現在 User 上
        if (!sessions.IsActive(User))
        {
            await HttpContext.SignOutAsync();
        }
        return Results.NoContent();
    }
}

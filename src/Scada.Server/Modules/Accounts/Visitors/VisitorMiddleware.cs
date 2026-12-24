using System.Net;
using Scada.Server.Deployment;
using Scada.Server.Modules.Accounts.Roles;

namespace Scada.Server.Modules.Accounts.Visitors;

/// <summary>
/// 只有標示 <see cref="AllowVisitorAttribute"/> 的端點、沒有帶登入 Cookie、且目前符合訪客條件時，
/// 才給予訪客身分；其他情況不改變請求，照原本的方式拒絕。
/// </summary>
internal sealed class VisitorMiddleware(RequestDelegate next)
{
    public async Task InvokeAsync(HttpContext context, RoleAccess access)
    {
        if (context.GetEndpoint()?.Metadata.GetMetadata<AllowVisitorAttribute>() is not null
            && context.User.Identity?.IsAuthenticated != true
            && !context.Request.Cookies.ContainsKey(AccountsModule.SessionCookie)
            && RequestOrigin.DirectSource(context) is IPAddress source
            && (await access.PublicSubsystemsAsync(source, context.RequestAborted)).Length > 0)
        {
            context.User = VisitorPrincipal.Create(source);
        }
        await next(context);
    }
}

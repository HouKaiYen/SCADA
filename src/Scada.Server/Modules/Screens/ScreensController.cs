using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Api;
using Scada.Server.Modules.Accounts.Roles;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Accounts.Visitors;

namespace Scada.Server.Modules.Screens;

/// <summary>監控畫面的資料快照；依帳號權限決定能不能看，操作員看不到通訊位址。</summary>
[Controller]
[Route("api/screens")]
[Authorize]
internal sealed class ScreensController(ScreenSnapshotService screens, OverviewService overviews, RoleAccess access) : ControllerBase
{
    [HttpGet("{screen}/snapshot")]
    [AllowViewing]
    [AllowVisitor]
    public async Task<IResult> SnapshotAsync([FromRoute] string screen, CancellationToken token)
    {
        if (screen == OverviewService.Screen)
        {
            return Results.Ok(await overviews.VisibleToAsync(User, await overviews.SummarizeAsync(token), token));
        }
        if (!ScreenSnapshotService.TryParsePage(screen, out string subsystemId, out Guid pageId))
        {
            return Results.NotFound();
        }
        if (!await access.CanViewPageAsync(User, RoleAccess.Slug(subsystemId, pageId), token))
        {
            return Results.StatusCode(403);
        }
        string[]? only = VisitorPrincipal.Is(User) ? await access.VisibleSubsystemsAsync(User, token) ?? [] : null;
        return await screens.PageSnapshotAsync(screen, subsystemId, pageId, only, token).ToHttpAsync();
    }
}

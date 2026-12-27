using Scada.Server.Modules.Screens.Overview;
using Scada.Server.Modules.Screens.Resolvers;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Api;
using Scada.Server.Modules.Accounts;

namespace Scada.Server.Modules.Screens;

/// <summary>監控畫面的資料快照；依帳號權限決定能不能看，操作員看不到通訊位址。</summary>
[Controller]
[Route("api/screens")]
[Authorize]
internal sealed class ScreensController(ScreenSnapshotService screens, OverviewService overviews,
    IEnumerable<IScreenResolver> resolvers) : ControllerBase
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
        if (resolvers.OfType<IContentScreenResolver>().FirstOrDefault(item => item.Handles(screen)) is not { } resolver)
        {
            return Results.NotFound();
        }
        if (!await resolver.CanViewAsync(User, screen, token))
        {
            return Results.StatusCode(403);
        }
        string[]? only = await resolver.VisitorScopeAsync(User, token);
        return await resolver.ContentAsync(screen, only, token) is { } content
            ? Results.Ok(await screens.ReadAsync(screen, content, only, token))
            : Results.NotFound();
    }
}

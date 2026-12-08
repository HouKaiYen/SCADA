using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Modules.Accounts;
using Scada.Server.Api;
using Scada.Server.Modules.Accounts.Roles;

namespace Scada.Server.Modules.Graphics;

[Controller]
[Route("api/graphics")]
[Authorize]
internal sealed class GraphicsController(GraphicsApiService graphics, RoleAccess access) : ControllerBase
{
    [HttpGet]
    public async Task<IResult> ListAsync(CancellationToken cancellationToken)
    {
        return await graphics.ListAsync(await access.VisiblePagesAsync(User, cancellationToken), cancellationToken).ToHttpAsync();
    }

    [HttpGet("{slug}")]
    public async Task<IResult> GetAsync([FromRoute] string slug, CancellationToken cancellationToken)
    {
        return await access.CanViewPageAsync(User, slug, cancellationToken)
            ? await graphics.GetAsync(slug, cancellationToken).ToHttpAsync() : Results.StatusCode(403);
    }

    [HttpGet("{slug}/background")]
    public async Task<IResult> BackgroundAsync([FromRoute] string slug, CancellationToken cancellationToken)
    {
        if (!await access.CanViewPageAsync(User, slug, cancellationToken))
        {
            return Results.StatusCode(403);
        }

        GraphicsApiService.BackgroundRow? background = await graphics.BackgroundAsync(slug, cancellationToken);
        if (background is null)
        {
            return Results.NotFound();
        }

        Response.Headers.CacheControl = "private, no-store";
        Response.Headers.XContentTypeOptions = "nosniff";
        return Results.File(background.Background, background.MediaType);
    }

    [HttpGet("{slug}/samples")]
    public async Task<IResult> SamplesAsync([FromRoute] string slug, CancellationToken cancellationToken)
    {
        return await access.CanViewPageAsync(User, slug, cancellationToken)
            ? await graphics.SamplesAsync(slug, cancellationToken).ToHttpAsync() : Results.StatusCode(403);
    }

    [HttpPut("{slug}")]
    [Authorize(Policy = AccountsModule.Import)]
    public Task<IResult> SaveAsync([FromRoute] string slug, [FromBody] GraphicsApiService.PageInput input, CancellationToken cancellationToken)
    {
        return graphics.SaveAsync(slug, input, cancellationToken).ToHttpAsync();
    }
}

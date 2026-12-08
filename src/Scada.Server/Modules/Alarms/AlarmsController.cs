using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Graphics;
using Scada.Server.Api;
using Scada.Server.Modules.Accounts.Roles;

namespace Scada.Server.Modules.Alarms;

[Controller]
[Route("api/alarms")]
[Authorize]
internal sealed class AlarmsController(AlarmApiService alarms, IAuthorizationService authorization, RoleAccess access) : ControllerBase
{
    [HttpPost("rules")]
    [Authorize(Policy = AccountsModule.Import)]
    public Task<IResult> CreateAsync([FromBody] AlarmApiService.RuleInput input, CancellationToken cancellationToken)
    {
        return alarms.CreateAsync(input, cancellationToken).ToHttpAsync();
    }

    [HttpGet("points")]
    public Task<IResult> PointCatalogAsync(CancellationToken cancellationToken)
    {
        return alarms.PointCatalogAsync(cancellationToken).ToHttpAsync();
    }

    [HttpGet("live")]
    public async Task<IResult> LiveAsync(CancellationToken cancellationToken)
    {
        return await alarms.LiveAsync(await access.VisiblePagesAsync(User, cancellationToken), cancellationToken).ToHttpAsync();
    }

    [HttpGet("history")]
    public async Task<IResult> HistoryAsync([FromQuery] DateTimeOffset? from, [FromQuery] DateTimeOffset? to,
        [FromQuery] string? category, [FromQuery] Guid? pointId, [FromQuery] Guid? deviceId,
        [FromQuery] int? priority, [FromQuery] int? limit, [FromQuery] int? offset, CancellationToken cancellationToken)
    {
        return await alarms.HistoryAsync(from, to, category, pointId, deviceId, priority, limit, offset,
            await access.VisiblePagesAsync(User, cancellationToken), cancellationToken).ToHttpAsync();
    }

    [HttpGet("{id:guid}/event")]
    public async Task<IResult> EventAsync([FromRoute] Guid id, CancellationToken cancellationToken)
    {
        bool canViewCamera = (await authorization.AuthorizeAsync(User, CameraStream.ViewPolicy)).Succeeded;
        return await alarms.EventAsync(id, canViewCamera, await access.VisiblePagesAsync(User, cancellationToken),
            cancellationToken).ToHttpAsync();
    }

    [HttpPost("{id:guid}/acknowledge")]
    [Authorize(Policy = AccountsModule.Control)]
    public Task<IResult> AcknowledgeAsync([FromRoute] Guid id, CancellationToken cancellationToken)
    {
        return alarms.AcknowledgeAsync(id, User.Identity!.Name!, cancellationToken).ToHttpAsync();
    }
}

using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Graphics;
using Scada.Server.Api;
using Scada.Server.Modules.Accounts.Roles;

namespace Scada.Server.Modules.Alarms;

[Controller]

[Authorize]
internal sealed class AlarmsController(AlarmService alarms, IAuthorizationService authorization, RoleAccess access) : ControllerBase
{
    [HttpPost("api/alarm-rules")]
    [Authorize(Policy = AccountsModule.Import)]
    public Task<IResult> CreateAsync([FromBody] AlarmService.RuleInput input, CancellationToken cancellationToken)
    {
        return alarms.CreateAsync(input, cancellationToken).ToHttpAsync();
    }

    [HttpGet("api/alarm-source-points")]
    public Task<IResult> PointCatalogAsync(CancellationToken cancellationToken)
    {
        return alarms.PointCatalogAsync(cancellationToken).ToHttpAsync();
    }

    [HttpGet("api/alarms")]
    public async Task<IResult> ListAsync([FromQuery] string? state,
        [FromQuery] DateTimeOffset? from, [FromQuery] DateTimeOffset? to,
        [FromQuery] string? category, [FromQuery] Guid? pointId, [FromQuery] Guid? deviceId,
        [FromQuery] int? priority, [FromQuery] int? limit, [FromQuery] int? offset, CancellationToken cancellationToken)
    {
        string[]? visiblePages = await access.VisiblePagesAsync(User, cancellationToken);
        return state switch
        {
            "active" => await alarms.LiveAsync(visiblePages, cancellationToken).ToHttpAsync(),
            null or "all" => await alarms.HistoryAsync(from, to, category, pointId, deviceId, priority, limit, offset,
                visiblePages, cancellationToken).ToHttpAsync(),
            _ => await Task.FromResult(OperationResult.Invalid).ToHttpAsync(),
        };
    }

    [HttpGet("api/alarms/{id:guid}")]
    public async Task<IResult> EventAsync([FromRoute] Guid id, CancellationToken cancellationToken)
    {
        bool canViewCamera = (await authorization.AuthorizeAsync(User, CameraStream.ViewPolicy)).Succeeded;
        return await alarms.EventAsync(id, canViewCamera, await access.VisiblePagesAsync(User, cancellationToken),
            cancellationToken).ToHttpAsync();
    }

    [HttpPut("api/alarms/{id:guid}/acknowledgement")]
    [Authorize(Policy = AccountsModule.Control)]
    public Task<IResult> AcknowledgeAsync([FromRoute] Guid id, CancellationToken cancellationToken)
    {
        return alarms.AcknowledgeAsync(id, User.Identity!.Name!, cancellationToken).ToHttpAsync();
    }
}

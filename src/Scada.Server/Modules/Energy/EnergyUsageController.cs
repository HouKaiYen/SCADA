using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.ModelBinding;
using Scada.Server.Api;

using Scada.Server.Modules.Accounts.Roles;

namespace Scada.Server.Modules.Energy;

[Controller]
[Route("api/energy/points/{pointId:guid}/usage")]
[Authorize]
internal sealed class EnergyUsageController(EnergyUsageService usage, RoleAccess access) : ControllerBase
{
    [HttpGet]
    public async Task<IResult> GetAsync([FromRoute] Guid pointId, [FromQuery, BindRequired] DateTimeOffset from,
        [FromQuery, BindRequired] DateTimeOffset to, CancellationToken token)
    {
        return await access.CanOnSubsystemAsync(User, MeterCatalog.Subsystem, RoleActions.View, token)
            ? await usage.ReadAsync(pointId, from, to, token).ToHttpAsync()
            : Results.Forbid();
    }
}

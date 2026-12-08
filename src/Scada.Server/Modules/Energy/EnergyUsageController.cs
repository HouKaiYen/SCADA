using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.ModelBinding;
using Scada.Server.Api;

namespace Scada.Server.Modules.Energy;

[Controller]
[Route("api/energy/points/{pointId:guid}/usage")]
[Authorize]
internal sealed class EnergyUsageController(EnergyUsageService usage) : ControllerBase
{
    [HttpGet]
    public Task<IResult> GetAsync([FromRoute] Guid pointId, [FromQuery, BindRequired] DateTimeOffset from,
        [FromQuery, BindRequired] DateTimeOffset to, CancellationToken token)
    {
        return usage.ReadAsync(pointId, from, to, token).ToHttpAsync();
    }
}

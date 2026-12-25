using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Accounts.Roles;
using Scada.Server.Api;

namespace Scada.Server.Modules.Acquisition;

[Controller]
[Route("api")]
[Authorize]
internal sealed class AcquisitionController(AcquisitionService acquisition, RoleAccess access) : ControllerBase
{
    [HttpGet("points/{pointId:guid}/latest")]
    public async Task<IResult> LatestAsync([FromRoute] Guid pointId, CancellationToken cancellationToken)
    {
        return await access.CanViewPointAsync(User, pointId, cancellationToken)
            ? await acquisition.LatestAsync(pointId, cancellationToken).ToHttpAsync()
            : Results.Forbid();
    }

    [HttpGet("points/{pointId:guid}/history")]
    public async Task<IResult> HistoryAsync([FromRoute] Guid pointId, [FromQuery] DateTimeOffset? from,
        [FromQuery] DateTimeOffset? to, [FromQuery] int? limit, CancellationToken cancellationToken)
    {
        return await access.CanViewPointAsync(User, pointId, cancellationToken)
            ? await acquisition.HistoryAsync(pointId, from, to, limit, cancellationToken).ToHttpAsync()
            : Results.Forbid();
    }

    [HttpPut("simulator/{address}")]
    [Authorize(Roles = AccountsModule.Engineer)]
    public Task<IResult> SetSimulatorReadingAsync([FromRoute] string address, [FromBody] AcquisitionService.SimulatorReading reading,
        CancellationToken cancellationToken)
    {
        return acquisition.SetSimulatorReading(address, reading, cancellationToken).ToHttpAsync();
    }
}

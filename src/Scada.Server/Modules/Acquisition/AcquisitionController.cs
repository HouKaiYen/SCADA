using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Modules.Accounts;
using Scada.Server.Api;

namespace Scada.Server.Modules.Acquisition;

[Controller]
[Route("api")]
[Authorize]
internal sealed class AcquisitionController(AcquisitionApiService acquisition) : ControllerBase
{
    [HttpGet("points/{pointId:guid}/latest")]
    public Task<IResult> LatestAsync([FromRoute] Guid pointId, CancellationToken cancellationToken)
    {
        return acquisition.LatestAsync(pointId, cancellationToken).ToHttpAsync();
    }

    [HttpGet("points/{pointId:guid}/history")]
    public Task<IResult> HistoryAsync([FromRoute] Guid pointId, [FromQuery] DateTimeOffset? from,
        [FromQuery] DateTimeOffset? to, [FromQuery] int? limit, CancellationToken cancellationToken)
    {
        return acquisition.HistoryAsync(pointId, from, to, limit, cancellationToken).ToHttpAsync();
    }

    [HttpPut("simulator/{address}")]
    [Authorize(Roles = AccountsModule.Administrator)]
    public Task<IResult> SetSimulatorReadingAsync([FromRoute] string address, [FromBody] AcquisitionApiService.SimulatorReading reading,
        CancellationToken cancellationToken)
    {
        return acquisition.SetSimulatorReading(address, reading, cancellationToken).ToHttpAsync();
    }
}

using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Api;
using Scada.Server.Modules.Accounts;

namespace Scada.Server.Modules.Sampling;

[Controller]
[Route("api/simulator")]
[Tags("Acquisition")]
[Authorize(Roles = AccountsModule.Engineer)]
internal sealed class SimulatorController(SimulatorService simulator) : ControllerBase
{
    [HttpPut("{address}")]
    public Task<IResult> SetReadingAsync([FromRoute] string address, [FromBody] SimulatorService.SimulatorReading reading,
        CancellationToken cancellationToken)
    {
        return simulator.SetSimulatorReading(address, reading, cancellationToken).ToHttpAsync();
    }
}

using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.ModelBinding;
using Scada.Server.Modules.Accounts;
using Scada.Server.Api;

namespace Scada.Server.Modules.Reliability;

[Controller]
[Route("api/reliability")]
[Authorize]
internal sealed class ReliabilityController(ReliabilityApiService reliability) : ControllerBase
{
    [HttpGet("devices")]
    public Task<IResult> ListDevicesAsync(CancellationToken cancellationToken) =>
        reliability.ListDevicesAsync(cancellationToken).ToHttpAsync();

    [HttpGet("devices/{deviceId:guid}/binding")]
    public Task<IResult> GetBindingAsync([FromRoute] Guid deviceId, CancellationToken cancellationToken) =>
        reliability.GetBindingAsync(deviceId, cancellationToken).ToHttpAsync();

    [HttpPut("devices/{deviceId:guid}/binding")]
    [Authorize(Policy = AccountsModule.Import)]
    public Task<IResult> SaveBindingAsync([FromRoute] Guid deviceId, [FromBody] ReliabilityApiService.BindingInput input,
        CancellationToken cancellationToken) =>
        reliability.SaveBindingAsync(deviceId, input, cancellationToken).ToHttpAsync();

    [HttpGet("devices/{deviceId:guid}/report")]
    public Task<IResult> ReportAsync([FromRoute] Guid deviceId, [FromQuery, BindRequired] DateTimeOffset from,
        [FromQuery, BindRequired] DateTimeOffset to, CancellationToken cancellationToken) =>
        reliability.ReportAsync(deviceId, from, to, cancellationToken).ToHttpAsync();
}

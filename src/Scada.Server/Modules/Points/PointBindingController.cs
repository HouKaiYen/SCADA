using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Api;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Audit;

namespace Scada.Server.Modules.Points;

[Controller]
[Route("api/points/{id:guid}/binding")]
[Authorize(Policy = AccountsModule.Import)]
internal sealed class PointBindingController(PointBindingService bindings) : ControllerBase
{
    internal sealed record BindingInput(string? ExpectedAddress, string? Address);

    [HttpGet]
    public Task<IResult> GetAsync([FromRoute] Guid id, CancellationToken token)
    {
        return bindings.ReadAsync(id, token).ToHttpAsync();
    }

    [HttpGet("changes")]
    public Task<IResult> HistoryAsync([FromRoute] Guid id, CancellationToken token)
    {
        return bindings.HistoryAsync(id, token).ToHttpAsync();
    }

    [HttpPut]
    [AuditedOperation("point.rebind")]
    public Task<IResult> PutAsync([FromRoute] Guid id, [FromBody] BindingInput input, CancellationToken token)
    {
        return bindings.RebindAsync(id, input.ExpectedAddress, input.Address, User.Identity!.Name!, token).ToHttpAsync();
    }
}

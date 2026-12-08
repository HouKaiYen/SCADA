using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Api;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Audit;

namespace Scada.Server.Modules.Points;

[Controller]
[Authorize(Policy = AccountsModule.Import)]
[Route("api/points/{id:guid}/binding")]
internal sealed class ProtocolPointBindingController(ProtocolPointBindings bindings) : ControllerBase
{
    internal sealed record Edit<T>(T? ExpectedAddress, T? Address) where T : class;

    [HttpGet("modbus")]
    public Task<IResult> GetModbusAsync([FromRoute] Guid id, CancellationToken token)
    {
        return bindings.ReadModbusAsync(id, token).ToHttpAsync();
    }

    [HttpPut("modbus")]
    [AuditedOperation("point.rebind")]
    public Task<IResult> RebindModbusAsync([FromRoute] Guid id, [FromBody] Edit<ProtocolPointBindings.ModbusAddress> input,
        CancellationToken token)
    {
        return bindings.RebindModbusAsync(id, input.ExpectedAddress, input.Address, User.Identity!.Name!, token).ToHttpAsync();
    }

    [HttpGet("bacnet")]
    public Task<IResult> GetBacnetAsync([FromRoute] Guid id, CancellationToken token)
    {
        return bindings.ReadBacnetAsync(id, token).ToHttpAsync();
    }

    [HttpPut("bacnet")]
    [AuditedOperation("point.rebind")]
    public Task<IResult> RebindBacnetAsync([FromRoute] Guid id, [FromBody] Edit<ProtocolPointBindings.BacnetAddress> input,
        CancellationToken token)
    {
        return bindings.RebindBacnetAsync(id, input.ExpectedAddress, input.Address, User.Identity!.Name!, token).ToHttpAsync();
    }
}

using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Api;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Accounts.Roles;
using Scada.Server.Modules.Audit;

namespace Scada.Server.Modules.Energy.VirtualMeters;

[Controller]
[Authorize]
[Route("api/virtual-meters")]
internal sealed class VirtualMeterController(VirtualMeterService meters, RoleAccess access) : EnergyViewController(access)
{
    [HttpGet]
    [AllowViewing]
    [AllowVisitor]
    public Task<IResult> ListAsync(CancellationToken token)
    {
        return ViewAsync(async () => Results.Ok(await meters.ListAsync(token)), token);
    }

    [HttpGet("{id:guid}")]
    [AllowViewing]
    [AllowVisitor]
    public Task<IResult> GetAsync([FromRoute] Guid id, CancellationToken token)
    {
        return ViewAsync(() => meters.GetAsync(id, token).ToHttpAsync(), token);
    }

    [HttpPut("{id:guid}")]
    [Authorize(Policy = AccountsModule.Import)]
    [AuditedOperation("energy.virtual-meter-settings")]
    public Task<IResult> SaveAsync([FromRoute] Guid id, [FromBody] VirtualMeterInput input, CancellationToken token)
    {
        return meters.SaveAsync(id, input, token).ToHttpAsync();
    }

    [HttpDelete("{id:guid}")]
    [Authorize(Policy = AccountsModule.Import)]
    [AuditedOperation("energy.virtual-meter-delete")]
    public Task<IResult> DeleteAsync([FromRoute] Guid id, [FromQuery] int revision, CancellationToken token)
    {
        return meters.DeleteAsync(id, revision, token).ToHttpAsync();
    }
}

using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Api;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Accounts.Roles;
using Scada.Server.Modules.Audit;

namespace Scada.Server.Modules.Energy.Meters;

[Controller]
[Authorize]
[Route("api/meters")]
internal sealed class MeterController(MeterService meters, RoleAccess access) : EnergyViewController(access)
{
    [HttpGet]
    [AllowViewing]
    [AllowVisitor]
    public Task<IResult> ListAsync([FromQuery] string? kind, CancellationToken token)
    {
        return ViewAsync(() => meters.ListAsync(kind, token).ToHttpAsync(), token);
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
    [AuditedOperation("energy.meter-settings")]
    public Task<IResult> SaveAsync([FromRoute] Guid id, [FromBody] MeterInput input, CancellationToken token)
    {
        return meters.SaveAsync(id, input, token).ToHttpAsync();
    }
}

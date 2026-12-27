using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Api;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Accounts.Roles;
using Scada.Server.Modules.Audit;

namespace Scada.Server.Modules.Energy.Tariffs;

[Controller]
[Authorize]
[Route("api/tariff-plans")]
internal sealed class TariffRateController(TariffRateService rates, RoleAccess access) : EnergyViewController(access)
{
    [HttpGet]
    [AllowViewing]
    [AllowVisitor]
    public Task<IResult> ListAsync(CancellationToken token)
    {
        return ViewAsync(async () => Results.Ok(await rates.ListAsync(token)), token);
    }

    [HttpPost("{planId}/rate-versions")]
    [Authorize(Policy = AccountsModule.Import)]
    [AuditedOperation("energy.tariff-rate-create")]
    public Task<IResult> CreateAsync([FromRoute] string planId, [FromBody] TariffRateVersionInput input,
        CancellationToken token)
    {
        return rates.SaveAsync(planId, null, input, token).ToHttpAsync();
    }

    [HttpPut("{planId}/rate-versions/{versionId:guid}")]
    [Authorize(Policy = AccountsModule.Import)]
    [AuditedOperation("energy.tariff-rate-update")]
    public Task<IResult> UpdateAsync([FromRoute] string planId, [FromRoute] Guid versionId,
        [FromBody] TariffRateVersionInput input, CancellationToken token)
    {
        return rates.SaveAsync(planId, versionId, input, token).ToHttpAsync();
    }

    [HttpDelete("{planId}/rate-versions/{versionId:guid}")]
    [Authorize(Policy = AccountsModule.Import)]
    [AuditedOperation("energy.tariff-rate-delete")]
    public Task<IResult> DeleteAsync([FromRoute] string planId, [FromRoute] Guid versionId, [FromQuery] int revision,
        CancellationToken token)
    {
        return rates.DeleteAsync(planId, versionId, revision, token).ToHttpAsync();
    }
}

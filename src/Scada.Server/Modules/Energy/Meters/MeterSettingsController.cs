using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Api;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Accounts.Roles;
using Scada.Server.Modules.Audit;

namespace Scada.Server.Modules.Energy.Meters;

[Controller]
[Authorize]
[Route("api")]
internal sealed class MeterSettingsController(MeterSettingsService settings, RoleAccess access) : EnergyViewController(access)
{
    [HttpGet("meter-sampling-defaults")]
    [AllowViewing]
    [AllowVisitor]
    public Task<IResult> GetSamplingAsync(CancellationToken token)
    {
        return ViewAsync(async () => Results.Ok(await settings.SamplingAsync(token)), token);
    }

    [HttpPut("meter-sampling-defaults")]
    [Authorize(Policy = AccountsModule.Import)]
    [AuditedOperation("energy.sampling-defaults")]
    public Task<IResult> SaveSamplingAsync([FromBody] SamplingDefaultsInput input, CancellationToken token)
    {
        return settings.SaveSamplingAsync(input, token).ToHttpAsync();
    }

    [HttpGet("tariff-settings/{kind}")]
    [AllowViewing]
    [AllowVisitor]
    public Task<IResult> GetTariffAsync([FromRoute] string kind, CancellationToken token)
    {
        return ViewAsync(() => settings.TariffAsync(kind, token).ToHttpAsync(), token);
    }

    [HttpPut("tariff-settings/{kind}")]
    [Authorize(Policy = AccountsModule.Import)]
    [AuditedOperation("energy.tariff-settings")]
    public Task<IResult> SaveTariffAsync([FromRoute] string kind, [FromBody] TariffSettingsInput input, CancellationToken token)
    {
        return settings.SaveTariffAsync(kind, input, token).ToHttpAsync();
    }

    [HttpGet("meter-card-orders/{kind}")]
    [AllowViewing]
    [AllowVisitor]
    public Task<IResult> GetCardOrderAsync([FromRoute] string kind, CancellationToken token)
    {
        return ViewAsync(() => settings.CardOrderAsync(kind, token).ToHttpAsync(), token);
    }

    [HttpPut("meter-card-orders/{kind}")]
    [Authorize(Policy = AccountsModule.Import)]
    [AuditedOperation("energy.card-order")]
    public Task<IResult> SaveCardOrderAsync([FromRoute] string kind, [FromBody] CardOrderInput input, CancellationToken token)
    {
        return settings.SaveCardOrderAsync(kind, input, token).ToHttpAsync();
    }
}

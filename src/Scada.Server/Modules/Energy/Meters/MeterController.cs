using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Api;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Audit;

namespace Scada.Server.Modules.Energy.Meters;

/// <summary>水電表與其取樣預設、電價設定、卡片順序。</summary>
[Controller]
[Authorize]
[Route("api")]
internal sealed class MeterController(MeterService meters, MeterSettingsService settings, RoleAccess access)
    : EnergyViewController(access)
{
    [HttpGet("meters")]
    [AllowViewing]
    [AllowVisitor]
    public Task<IResult> ListAsync([FromQuery] string? kind, CancellationToken token)
    {
        return ViewAsync(() => meters.ListAsync(kind, token).ToHttpAsync(), token);
    }

    [HttpGet("meters/{id:guid}")]
    [AllowViewing]
    [AllowVisitor]
    public Task<IResult> GetAsync([FromRoute] Guid id, CancellationToken token)
    {
        return ViewAsync(() => meters.GetAsync(id, token).ToHttpAsync(), token);
    }

    [HttpPut("meters/{id:guid}")]
    [Authorize(Policy = AccountsModule.Import)]
    [AuditedOperation("energy.meter-settings")]
    public Task<IResult> SaveAsync([FromRoute] Guid id, [FromBody] MeterInput input, CancellationToken token)
    {
        return meters.SaveAsync(id, input, token).ToHttpAsync();
    }

    // 分類沿用原本的名稱，API 文件內容不變
    [HttpGet("meter-sampling-defaults")]
    [Tags("MeterSettings")]
    [AllowViewing]
    [AllowVisitor]
    public Task<IResult> GetSamplingAsync(CancellationToken token)
    {
        return ViewAsync(async () => Results.Ok(await settings.SamplingAsync(token)), token);
    }

    [HttpPut("meter-sampling-defaults")]
    [Tags("MeterSettings")]
    [Authorize(Policy = AccountsModule.Import)]
    [AuditedOperation("energy.sampling-defaults")]
    public Task<IResult> SaveSamplingAsync([FromBody] SamplingDefaultsInput input, CancellationToken token)
    {
        return settings.SaveSamplingAsync(input, token).ToHttpAsync();
    }

    [HttpGet("tariff-settings/{kind}")]
    [Tags("MeterSettings")]
    [AllowViewing]
    [AllowVisitor]
    public Task<IResult> GetTariffAsync([FromRoute] string kind, CancellationToken token)
    {
        return ViewAsync(() => settings.TariffAsync(kind, token).ToHttpAsync(), token);
    }

    [HttpPut("tariff-settings/{kind}")]
    [Tags("MeterSettings")]
    [Authorize(Policy = AccountsModule.Import)]
    [AuditedOperation("energy.tariff-settings")]
    public Task<IResult> SaveTariffAsync([FromRoute] string kind, [FromBody] TariffSettingsInput input, CancellationToken token)
    {
        return settings.SaveTariffAsync(kind, input, token).ToHttpAsync();
    }

    [HttpGet("meter-card-orders/{kind}")]
    [Tags("MeterSettings")]
    [AllowViewing]
    [AllowVisitor]
    public Task<IResult> GetCardOrderAsync([FromRoute] string kind, CancellationToken token)
    {
        return ViewAsync(() => settings.CardOrderAsync(kind, token).ToHttpAsync(), token);
    }

    [HttpPut("meter-card-orders/{kind}")]
    [Tags("MeterSettings")]
    [Authorize(Policy = AccountsModule.Import)]
    [AuditedOperation("energy.card-order")]
    public Task<IResult> SaveCardOrderAsync([FromRoute] string kind, [FromBody] CardOrderInput input, CancellationToken token)
    {
        return settings.SaveCardOrderAsync(kind, input, token).ToHttpAsync();
    }
}

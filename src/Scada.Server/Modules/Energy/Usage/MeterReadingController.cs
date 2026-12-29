using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Api;
using Scada.Server.Modules.Accounts;

namespace Scada.Server.Modules.Energy.Usage;

/// <summary>水電表與虛擬電表的歷史與用量查詢，以及個人的比較對象。</summary>
[Controller]
[Authorize]
[Route("api")]
internal sealed class MeterReadingController(MeterHistoryReader history, MeterUsageReader usage,
    MeterComparisonService comparisons, RoleAccess access)
    : EnergyViewController(access)
{
    [HttpGet("meters/{id:guid}/history")]
    [ProducesResponseType<MeterHistoryView>(StatusCodes.Status200OK)]
    [AllowViewing]
    [AllowVisitor]
    public Task<IResult> GetMeterHistoryAsync([FromRoute] Guid id, [FromQuery] string? range,
        [FromQuery] DateTimeOffset? from, [FromQuery] DateTimeOffset? to, [FromQuery] int? step,
        [FromQuery] string[]? measure, CancellationToken token)
    {
        return ViewAsync(() => history.ReadAsync(id, false, new(range, from, to, step, measure ?? []), token)
            .ToHttpAsync(), token);
    }

    [HttpGet("virtual-meters/{id:guid}/history")]
    [ProducesResponseType<MeterHistoryView>(StatusCodes.Status200OK)]
    [AllowViewing]
    [AllowVisitor]
    public Task<IResult> GetVirtualMeterHistoryAsync([FromRoute] Guid id, [FromQuery] string? range,
        [FromQuery] DateTimeOffset? from, [FromQuery] DateTimeOffset? to, [FromQuery] int? step,
        [FromQuery] string[]? measure, CancellationToken token)
    {
        return ViewAsync(() => history.ReadAsync(id, true, new(range, from, to, step, measure ?? []), token)
            .ToHttpAsync(), token);
    }

    [HttpGet("meter-usages")]
    [AllowViewing]
    [AllowVisitor]
    public Task<IResult> GetUsagesAsync([FromQuery] string? kind, [FromQuery] string? range,
        [FromQuery] DateOnly? from, [FromQuery] DateOnly? to, [FromQuery] Guid[]? id,
        CancellationToken token)
    {
        return ViewAsync(() => usage.ReadAsync(kind, range, from, to, id ?? [], token).ToHttpAsync(), token);
    }

    [HttpGet("meter-period-usages")]
    [AllowViewing]
    [AllowVisitor]
    public Task<IResult> GetPeriodUsagesAsync([FromQuery] string? kind, [FromQuery] DateOnly? from, [FromQuery] DateOnly? to,
        [FromQuery] Guid[]? id, CancellationToken token)
    {
        return ViewAsync(() => usage.ReadPeriodAsync(kind, from, to, id ?? [], token).ToHttpAsync(), token);
    }

    [HttpGet("billing-usages/{kind}")]
    [AllowViewing]
    [AllowVisitor]
    public Task<IResult> GetBillingUsageAsync([FromRoute] string kind, [FromQuery] string? month,
        [FromQuery] Guid? meterId, CancellationToken token)
    {
        return ViewAsync(() => usage.BillingAsync(kind, month, meterId, token).ToHttpAsync(), token);
    }

    /// <summary>目前登入帳號自己的比較對象與總表；屬個人偏好，不開放訪客、不記稽核。</summary>
    [HttpGet("meter-comparisons/{kind}")]
    [AllowViewing]
    public Task<IResult> GetComparisonAsync([FromRoute] string kind, CancellationToken token)
    {
        return ViewAsync(() => comparisons.GetAsync(User.Identity!.Name!, kind, token).ToHttpAsync(), token);
    }

    [HttpPut("meter-comparisons/{kind}")]
    public Task<IResult> SaveComparisonAsync([FromRoute] string kind, [FromBody] MeterComparisonValue input, CancellationToken token)
    {
        return ViewAsync(() => comparisons.SaveAsync(User.Identity!.Name!, kind, input, token).ToHttpAsync(), token);
    }
}

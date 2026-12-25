using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.ModelBinding;
using Scada.Server.Modules.Accounts;
using Scada.Server.Api;

namespace Scada.Server.Modules.Reliability;

[Controller]
[Route("api/reliability")]
[Authorize(Policy = AccountsModule.Import)] // 可靠度不屬於子系統授權，僅限工程人員
internal sealed class ReliabilityController(ReliabilityService reliability)
    : ControllerBase
{
    [HttpGet("equipment")]
    public Task<IResult> ListEquipmentAsync(CancellationToken cancellationToken)
    {
        return reliability.ListAsync(cancellationToken).ToHttpAsync();
    }

    [HttpPut("equipment/{equipmentId:guid}/binding")]
    public Task<IResult> SaveEquipmentBindingAsync([FromRoute] Guid equipmentId,
        [FromBody] ReliabilityService.BindingInput input, CancellationToken cancellationToken)
    {
        return reliability.SaveAsync(equipmentId, input, cancellationToken).ToHttpAsync();
    }

    [HttpDelete("equipment/{equipmentId:guid}/binding")]
    public Task<IResult> DeleteEquipmentBindingAsync([FromRoute] Guid equipmentId, CancellationToken cancellationToken)
    {
        return reliability.DeleteAsync(equipmentId, cancellationToken).ToHttpAsync();
    }

    [HttpGet("equipment/{equipmentId:guid}/report")]
    public Task<IResult> EquipmentReportAsync([FromRoute] Guid equipmentId,
        [FromQuery, BindRequired] DateTimeOffset from, [FromQuery, BindRequired] DateTimeOffset to,
        CancellationToken cancellationToken)
    {
        return reliability.ReportAsync(equipmentId, from, to, cancellationToken).ToHttpAsync();
    }

    [HttpGet("reports")]
    public Task<IResult> ListReportsAsync(CancellationToken cancellationToken)
    {
        return reliability.ResultsAsync(cancellationToken).ToHttpAsync();
    }
}

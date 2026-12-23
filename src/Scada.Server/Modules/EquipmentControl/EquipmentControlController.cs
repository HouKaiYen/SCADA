using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Scada.Server.Modules.EquipmentControl;

[Controller]
[Route("api/points/{pointId:guid}/commands")]
[Authorize]
internal sealed class EquipmentControlController(IEquipmentControl control) : ControllerBase
{
    internal sealed record ControlInput(double? Value);

    [HttpPost]
    public async Task<IResult> ExecuteAsync([FromRoute] Guid pointId, [FromBody] ControlInput input,
        CancellationToken cancellationToken)
    {
        if (input.Value is not double value || !double.IsFinite(value))
        {
            return Results.BadRequest();
        }

        EquipmentControlRequest request = new(pointId, value, User.Identity!.Name!, EquipmentCommandSource.Manual);
        EquipmentControlAudit result = await control.ExecuteAsync(request, cancellationToken);
        object response = new
        {
            result.Id,
            result.PointId,
            result.Value,
            result.AcceptedAt,
            result.ExecutedAt,
            result.Outcome,
            result.Feedback,
            result.ObservedValue
        };
        return result.Outcome switch
        {
            "rejected" => Results.StatusCode(StatusCodes.Status403Forbidden),
            "superseded" => Results.Conflict(response),
            "failed" => Results.Json(response, statusCode: StatusCodes.Status502BadGateway),
            _ => Results.Ok(response)
        };
    }
}

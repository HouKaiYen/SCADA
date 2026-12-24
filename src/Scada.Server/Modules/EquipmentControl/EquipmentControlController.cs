using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Scada.Server.Modules.EquipmentControl;

[Controller]
[Route("api/points/{pointId:guid}/commands")]
[Authorize]
internal sealed class EquipmentControlController(IEquipmentControl control) : ControllerBase
{
    /// <summary>控制命令內容；Kind 省略或為 control 是設備控制，arming 是點位警報開關（Value 1 開啟、0 關閉）。</summary>
    internal sealed record ControlInput(double? Value, string? Kind = null);

    [HttpPost]
    public async Task<IResult> ExecuteAsync([FromRoute] Guid pointId, [FromBody] ControlInput input,
        CancellationToken cancellationToken)
    {
        if (input.Value is not double value || !double.IsFinite(value)
            || !TryReadKind(input.Kind, out EquipmentControlKind kind)
            || (kind == EquipmentControlKind.Arming && value is not (0d or 1d)))
        {
            return Results.BadRequest();
        }

        EquipmentControlRequest request = new(pointId, value, User.Identity!.Name!, EquipmentCommandSource.Manual, kind);
        EquipmentControlAudit result = await control.ExecuteAsync(request, cancellationToken);
        object response = new
        {
            result.Id,
            result.PointId,
            result.TargetKind,
            result.Value,
            result.AcceptedAt,
            result.ExecutedAt,
            result.Outcome,
            result.Feedback,
            result.ObservedValue
        };
        return result.Outcome switch
        {
            "rejected" when result.Reason == ControlReasons.OutOfRange => Results.ValidationProblem(
                new Dictionary<string, string[]> { ["value"] = ["超出設定的範圍，沒有送出"] }),
            "rejected" => Results.StatusCode(StatusCodes.Status403Forbidden),
            "failed" => Results.Json(response, statusCode: StatusCodes.Status502BadGateway),
            _ => Results.Ok(response)
        };
    }

    private static bool TryReadKind(string? text, out EquipmentControlKind kind)
    {
        kind = EquipmentControlKind.Control;
        switch (text)
        {
            case null or "control":
                return true;
            case "arming":
                kind = EquipmentControlKind.Arming;
                return true;
            default:
                return false;
        }
    }
}

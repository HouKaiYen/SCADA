using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Scada.Server.Modules.EquipmentControl;

[Controller]
[Route("api/points/{pointId:guid}/commands")]
[Authorize]
internal sealed class EquipmentControlController(IEquipmentControl control) : ControllerBase
{
    /// <summary>
    /// 控制命令內容；Kind 省略或為 control 是設備控制，arming 是點位警報開關（Value 1 開啟、0 關閉），
    /// release 是交還設備自動控制（不帶 Value）。
    /// </summary>
    internal sealed record ControlInput(double? Value = null, string? Kind = null);

    [HttpPost]
    public async Task<IResult> ExecuteAsync([FromRoute] Guid pointId, [FromBody] ControlInput input,
        CancellationToken cancellationToken)
    {
        if (!TryReadKind(input.Kind, out EquipmentControlKind kind)
            || (kind == EquipmentControlKind.Release
                ? input.Value is not null
                : input.Value is not double given || !double.IsFinite(given)
                    || (kind == EquipmentControlKind.Arming && given is not (0d or 1d))))
        {
            return Results.BadRequest();
        }

        EquipmentControlRequest request = new(pointId, input.Value ?? 0, User.Identity!.Name!, EquipmentCommandSource.Manual, kind);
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
            "rejected" when result.Reason == ControlReasons.NotReleasable => Results.ValidationProblem(
                new Dictionary<string, string[]> { ["kind"] = ["這個點位不能交還設備自動控制"] }),
            "rejected" when result.Reason == ControlReasons.OutOfRange => Results.ValidationProblem(
                new Dictionary<string, string[]> { ["value"] = ["超出設定的範圍，沒有送出"] }),
            "rejected" when result.Reason == ControlReasons.TrialEnded => Results.ValidationProblem(
                new Dictionary<string, string[]> { [""] = ["試用已結束，控制已停止；請再次啟用試用或插上授權隨身碟"] }),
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
            case "release":
                kind = EquipmentControlKind.Release;
                return true;
            default:
                return false;
        }
    }
}

using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Modules.Accounts.Roles;
using Scada.Server.Modules.EquipmentControl.Schedules;
using Scada.Server.Modules.Accounts;

namespace Scada.Server.Modules.EquipmentControl.History;

/// <summary>控制對象（可控制點位或點位警報開關）的狀態摘要與紀錄；需所屬設備的查看權。</summary>
[Controller]
[Authorize]
[Route("api/control/targets/{pointId:guid}")]
internal sealed class ControlTargetController(ControlHistoryReader history, RoleAccess access)
    : ControllerBase
{
    [HttpGet("summary")]
    [AllowViewing]
    public async Task<IResult> SummaryAsync([FromRoute] Guid pointId, [FromQuery] string? kind, CancellationToken token)
    {
        kind ??= ScheduleDefinitionRules.ControlKind;
        return await RejectAsync(pointId, kind, token) ?? Results.Ok(await history.SummaryAsync(pointId, kind, token));
    }

    [HttpGet("history")]
    [AllowViewing]
    public async Task<IResult> HistoryAsync([FromRoute] Guid pointId, [FromQuery] string? kind,
        [FromQuery] DateTimeOffset? from, [FromQuery] DateTimeOffset? to, [FromQuery] int? take, CancellationToken token)
    {
        kind ??= ScheduleDefinitionRules.ControlKind;
        int count = take ?? ControlHistoryReader.MaxRecords;
        return await RejectAsync(pointId, kind, token) ?? (count is < 1 or > ControlHistoryReader.MaxRecords
            ? Results.BadRequest()
            : Results.Ok(await history.HistoryAsync(pointId, kind, from, to, count, token)));
    }

    /// <summary>不屬於任何設備的點位只有工程人員可查；無權者不得得知點位是否存在。</summary>
    private async Task<IResult?> RejectAsync(Guid pointId, string kind, CancellationToken token)
    {
        if (kind is not (ScheduleDefinitionRules.ControlKind or ScheduleDefinitionRules.ArmingKind))
        {
            return Results.BadRequest();
        }

        bool allowed = await access.EquipmentOfPointAsync(pointId, token) is Guid equipment
            ? await access.CanOnEquipmentAsync(User.Identity!.Name!, equipment, RoleActions.View, token)
            : await access.VisibleSubsystemsAsync(User, token) is null;
        if (!allowed)
        {
            return Results.StatusCode(StatusCodes.Status403Forbidden);
        }

        return await history.PointExistsAsync(pointId, token) ? null : Results.NotFound();
    }
}

using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Modules.Accounts.Roles;
using Scada.Server.Modules.EquipmentControl.Schedules;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Accounts.Visitors;

namespace Scada.Server.Modules.EquipmentControl.History;

/// <summary>控制對象（可控制點位或點位警報開關）的狀態摘要與紀錄；需所屬設備的查看權。</summary>
[Controller]
[Authorize]
[Route("api/control/targets")]
internal sealed class ControlTargetController(ControlHistoryReader history, RoleAccess access,
    ScheduleCatalog schedules) : ControllerBase
{
    /// <summary>一次查詢的點位上限。</summary>
    public const int MaxTargets = 200;

    /// <summary>多個點位的狀態摘要，供畫面一次讀完；不存在或無權查看的點位不在結果內。</summary>
    [HttpGet]
    [AllowViewing]
    [AllowVisitor]
    public async Task<IResult> SummariesAsync([FromQuery] Guid[] pointId, [FromQuery] string? kind, CancellationToken token)
    {
        kind ??= ScheduleDefinitionRules.ControlKind;
        Guid[] wanted = [.. pointId.Distinct()];
        if (!IsKind(kind) || wanted.Length > MaxTargets)
        {
            return Results.BadRequest();
        }

        string[]? subsystems = await access.VisibleSubsystemsAsync(User, token);
        Guid[] shown = subsystems is null
            ? await history.ExistingPointsAsync(wanted, token)
            : [.. await access.PointsInAsync(wanted, subsystems, token)];
        return Results.Ok(await history.SummariesAsync(shown, kind, await NamedSchedulesAsync(token), token));
    }

    [HttpGet("{pointId:guid}/history")]
    [AllowViewing]
    [AllowVisitor]
    public async Task<IResult> HistoryAsync([FromRoute] Guid pointId, [FromQuery] string? kind,
        [FromQuery] DateTimeOffset? from, [FromQuery] DateTimeOffset? to, [FromQuery] int? take, CancellationToken token)
    {
        kind ??= ScheduleDefinitionRules.ControlKind;
        int count = take ?? ControlHistoryReader.MaxRecords;
        return await RejectAsync(pointId, kind, token) ?? (count is < 1 or > ControlHistoryReader.MaxRecords
            ? Results.BadRequest()
            : Results.Ok(await history.HistoryAsync(pointId, kind, from, to, count, await NamedSchedulesAsync(token), token)));
    }

    /// <summary>訪客只看得到可查看排程的名稱與下一次執行；有帳號者為 null（不限制）。</summary>
    private async Task<IReadOnlySet<Guid>?> NamedSchedulesAsync(CancellationToken token)
    {
        return VisitorPrincipal.Is(User) ? await schedules.VisibleIdsAsync(User, token) : null;
    }

    private static bool IsKind(string kind) => kind is ScheduleDefinitionRules.ControlKind or ScheduleDefinitionRules.ArmingKind;

    /// <summary>不屬於任何設備的點位只有工程人員可查；無權者不得得知點位是否存在。</summary>
    private async Task<IResult?> RejectAsync(Guid pointId, string kind, CancellationToken token)
    {
        if (!IsKind(kind))
        {
            return Results.BadRequest();
        }

        bool allowed = await access.EquipmentOfPointAsync(pointId, token) is Guid equipment
            ? await access.CanViewEquipmentAsync(User, equipment, token)
            : await access.VisibleSubsystemsAsync(User, token) is null;
        if (!allowed)
        {
            return Results.StatusCode(StatusCodes.Status403Forbidden);
        }

        return await history.PointExistsAsync(pointId, token) ? null : Results.NotFound();
    }
}

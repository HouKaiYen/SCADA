using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Modules.Accounts.Roles;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Accounts.Visitors;
using Scada.Server.Modules.EquipmentControl.Schedules;

namespace Scada.Server.Modules.EquipmentControl.OperationLog;

/// <summary>操作紀錄：合併 HTTP 稽核與控制稽核，只列出帳號可查看設備的紀錄。</summary>
[Controller]
[Authorize]
[Route("api/operation-log")]
internal sealed class OperationLogController(OperationLogQuery log, RoleAccess access, ScheduleCatalog schedules)
    : ControllerBase
{
    private static readonly string[] Sources = ["manual", "schedule", "rule", "loadShedding"];
    private static readonly string[] ResultCodes = ["success", "failed", "timeout", "skipped", "missed"];

    [HttpGet]
    [AllowViewing]
    [AllowVisitor]
    public async Task<IResult> ListAsync([FromQuery] DateTimeOffset? from, [FromQuery] DateTimeOffset? to,
        [FromQuery] string? source, [FromQuery] string? result, [FromQuery] string? text, [FromQuery] string? subsystem,
        [FromQuery] Guid? equipment, [FromQuery] string[]? action, [FromQuery] string? before, [FromQuery] int? limit, CancellationToken token)
    {
        string[]? visible = await access.VisibleSubsystemsAsync(User, token);
        if (visible is { Length: 0 })
        {
            return Results.StatusCode(StatusCodes.Status403Forbidden);
        }

        OperationCursor? cursor = null;
        if (limit is < 1 or > 200 || (from is not null && to is not null && from >= to)
            || (!string.IsNullOrEmpty(source) && !Sources.Contains(source))
            || (!string.IsNullOrEmpty(result) && !ResultCodes.Contains(result))
            || (!string.IsNullOrEmpty(before) && (cursor = OperationCursor.Parse(before)) is null))
        {
            return Results.BadRequest();
        }

        OperationFilter filter = new(from?.ToUniversalTime(), to?.ToUniversalTime(), Empty(source), Empty(result), Empty(text?.Trim()),
            Empty(subsystem), equipment, action is { Length: > 0 } ? action : null);
        IReadOnlySet<Guid>? named = VisitorPrincipal.Is(User) ? await schedules.VisibleIdsAsync(User, token) : null;
        return Results.Ok(await log.ListAsync(filter, cursor, limit ?? 50, visible, named, token));

        static string? Empty(string? value) => string.IsNullOrEmpty(value) ? null : value;
    }
}

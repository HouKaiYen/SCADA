using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Accounts.Roles;
using Scada.Server.Modules.EquipmentControl.OperationLog;

namespace Scada.Server.Modules.EquipmentControl.Conflicts;

/// <summary>控制衝突：同一控制對象短時間內被不同來源改成不同的值；只列出帳號可查看的設備。</summary>
[Controller]
[Authorize]
[Route("api/control-conflicts")]
internal sealed class ControlConflictController(ControlConflictQuery conflicts, RoleAccess access) : ControllerBase
{
    private const int DefaultWithinSeconds = 600;
    private const int MaxWithinSeconds = 3600;

    [HttpGet]
    [AllowViewing]
    [ProducesResponseType<ControlConflictPage>(StatusCodes.Status200OK)]
    public async Task<IResult> ListAsync([FromQuery] int? withinSeconds, [FromQuery] DateTimeOffset? from,
        [FromQuery] DateTimeOffset? to, [FromQuery] string? subsystem, [FromQuery] Guid? equipment, [FromQuery] string? before,
        [FromQuery] int? limit, CancellationToken token)
    {
        OperationCursor? cursor = null;
        if (withinSeconds is < 1 or > MaxWithinSeconds || limit is < 1 or > 200 || (from is not null && to is not null && from >= to)
            || (!string.IsNullOrEmpty(before) && (cursor = OperationCursor.Parse(before)) is null))
        {
            return Results.BadRequest();
        }

        ControlConflictFilter filter = new(TimeSpan.FromSeconds(withinSeconds ?? DefaultWithinSeconds), from?.ToUniversalTime(),
            to?.ToUniversalTime(), string.IsNullOrEmpty(subsystem) ? null : subsystem, equipment);
        return Results.Ok(await conflicts.ListAsync(filter, cursor, limit ?? 50,
            await access.VisibleSubsystemsAsync(User, token), token));
    }
}

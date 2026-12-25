using System.Text;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Modules.Audit;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Cameras;
using Scada.Server.Api;
using Scada.Server.Modules.Accounts.Roles;
using Scada.Server.Modules.Accounts.Visitors;

namespace Scada.Server.Modules.Alarms;

[Controller]

[Authorize]
internal sealed class AlarmsController(AlarmService alarms, IAuthorizationService authorization, RoleAccess access,
    AccountSessions sessions) : ControllerBase
{
    [HttpPost("api/alarm-rules")]
    [Authorize(Policy = AccountsModule.Import)]
    public Task<IResult> CreateAsync([FromBody] AlarmService.RuleInput input, CancellationToken cancellationToken)
    {
        return alarms.CreateAsync(input, cancellationToken).ToHttpAsync();
    }

    /// <summary>單一警報規則（含警報群組圖示）；不可見的頁面路徑不回傳。</summary>
    [HttpGet("api/alarm-rules/{id:guid}")]
    public async Task<IResult> RuleAsync([FromRoute] Guid id, CancellationToken cancellationToken)
    {
        return await alarms.RuleAsync(id, await access.VisibleSubsystemsAsync(User, cancellationToken),
            await access.VisiblePagesAsync(User, cancellationToken), cancellationToken).ToHttpAsync();
    }

    /// <summary>建立規則時可引用的點位；與建立規則相同權限。</summary>
    [HttpGet("api/alarm-source-points")]
    [Authorize(Policy = AccountsModule.Import)]
    public Task<IResult> PointCatalogAsync(CancellationToken cancellationToken)
    {
        return alarms.PointCatalogAsync(cancellationToken).ToHttpAsync();
    }

    /// <summary>
    /// 警報集合：state 為 active（未復歸或未確認）或 all（歷史，預設）；可依時間、等級、子系統、頁面、設備、點位篩選。
    /// format 為 csv 時以同一集合的 CSV 表示匯出，最多一萬筆。
    /// </summary>
    [HttpGet("api/alarms")]
    [AllowViewing]
    [AllowVisitor]
    public async Task<IResult> ListAsync([FromQuery] string? state, [FromQuery] string? format,
        [FromQuery] DateTimeOffset? from, [FromQuery] DateTimeOffset? to,
        [FromQuery] string? category, [FromQuery] Guid? pointId, [FromQuery] Guid? deviceId,
        [FromQuery] int? priority, [FromQuery] string? level, [FromQuery] string? subsystem,
        [FromQuery] Guid? pageId, [FromQuery] Guid? equipmentId,
        [FromQuery] int? limit, [FromQuery] int? offset, CancellationToken cancellationToken)
    {
        bool visitor = VisitorPrincipal.Is(User);
        AlarmService.Filter filter = new(from, to, category, pointId, deviceId, priority, level, subsystem, pageId, equipmentId);
        if (state is not (null or "active" or "all") || format is not (null or "json" or "csv"))
        {
            return await Task.FromResult(OperationResult.Invalid).ToHttpAsync();
        }

        string[]? visibleSubsystems = await access.VisibleSubsystemsAsync(User, cancellationToken);
        if (format == "csv")
        {
            // 匯出不是查看畫面，僅供查看時要先重新登入。
            if (visitor)
            {
                return Results.Unauthorized();
            }

            if (!sessions.IsActive(User))
            {
                return Results.Json(new { code = AccountsModule.SessionExpiredCode },
                    statusCode: StatusCodes.Status401Unauthorized);
            }

            OperationResult exported = await alarms.ExportAsync(filter, state == "active", limit, visibleSubsystems,
                cancellationToken);
            return exported.Status == OperationStatus.Completed
                ? Results.File([.. Encoding.UTF8.GetPreamble(), .. Encoding.UTF8.GetBytes((string)exported.Data!)],
                    "text/csv; charset=utf-8", "alarms.csv")
                : await Task.FromResult(exported).ToHttpAsync();
        }

        string[]? visiblePages = await access.VisiblePagesAsync(User, cancellationToken);
        return state == "active"
            ? await alarms.LiveAsync(filter, visibleSubsystems, visiblePages, visitor, cancellationToken).ToHttpAsync()
            : await alarms.HistoryAsync(filter, limit, offset, visibleSubsystems, visiblePages, visitor, cancellationToken)
                .ToHttpAsync();
    }

    [HttpGet("api/alarms/{id:guid}")]
    [AllowViewing]
    [AllowVisitor]
    public async Task<IResult> EventAsync([FromRoute] Guid id, CancellationToken cancellationToken)
    {
        bool canViewCamera = sessions.IsActive(User)
            && (await authorization.AuthorizeAsync(User, CameraPlayback.AliasPolicy)).Succeeded;
        return await alarms.EventAsync(id, canViewCamera, await access.VisibleSubsystemsAsync(User, cancellationToken),
            await access.VisiblePagesAsync(User, cancellationToken), VisitorPrincipal.Is(User), cancellationToken).ToHttpAsync();
    }

    [HttpPut("api/alarms/{id:guid}/acknowledgement")]
    [Authorize(Policy = AccountsModule.Control)]
    [AuditedOperation("alarm.acknowledge")]
    public async Task<IResult> AcknowledgeAsync([FromRoute] Guid id, CancellationToken cancellationToken)
    {
        return await alarms.AcknowledgeAsync(id, User.Identity!.Name!,
            await access.VisibleSubsystemsAsync(User, cancellationToken), cancellationToken).ToHttpAsync();
    }
}

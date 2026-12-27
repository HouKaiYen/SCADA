using Scada.Server.Modules.Cameras.Streaming;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Modules.Audit;
using Scada.Server.Modules.Accounts;
using Scada.Server.Api;
using Scada.Server.Modules.Accounts.Roles;
using Scada.Server.Modules.Accounts.Visitors;

namespace Scada.Server.Modules.Alarms;

[Controller]

[Authorize]
internal sealed class AlarmsController(AlarmService alarms, AlarmCountReader counts,
    AlarmAcknowledgementService acknowledgements, IAuthorizationService authorization, RoleAccess access, AccountSessions sessions) : ControllerBase
{
    /// <summary>
    /// 警報集合：state 為 active（未復歸或未確認）或 all（歷史，預設）；可依時間、等級、子系統、頁面、設備、點位篩選。
    /// </summary>
    [HttpGet("api/alarms")]
    [AllowViewing]
    [AllowVisitor]
    public async Task<IResult> ListAsync([FromQuery] string? state,
        [FromQuery] DateTimeOffset? from, [FromQuery] DateTimeOffset? to,
        [FromQuery] string? category, [FromQuery] Guid[]? pointId, [FromQuery] Guid? deviceId,
        [FromQuery] int? priority, [FromQuery] string? level, [FromQuery] string? subsystem,
        [FromQuery] Guid? pageId, [FromQuery] Guid? equipmentId,
        [FromQuery] bool? acknowledged, [FromQuery] bool? recovered, [FromQuery] Guid? after, [FromQuery] string? order,
        [FromQuery] int? limit, [FromQuery] int? offset, CancellationToken cancellationToken)
    {
        bool visitor = VisitorPrincipal.Is(User);
        AlarmService.Filter filter = new(from, to, category, pointId, deviceId, priority, level, subsystem, pageId, equipmentId,
            acknowledged, recovered);
        if (state is not (null or "active" or "all") || order is not (null or "newest"))
        {
            return await Task.FromResult(OperationResult.Invalid).ToHttpAsync();
        }

        string[]? visibleSubsystems = await access.VisibleSubsystemsAsync(User, cancellationToken);
        string[]? visiblePages = await access.VisiblePagesAsync(User, cancellationToken);
        return state == "active"
            ? await alarms.LiveAsync(filter, limit, after, order == "newest", visibleSubsystems, visiblePages, visitor,
                cancellationToken).ToHttpAsync()
            : await alarms.HistoryAsync(filter, limit, offset, visibleSubsystems, visiblePages, visitor, cancellationToken)
                .ToHttpAsync();
    }

    /// <summary>各等級的即時警報則數，可依等級與子系統篩選；畫面平時只讀則數，不讀警報內容。</summary>
    [HttpGet("api/alarm-counts")]
    [AllowViewing]
    [AllowVisitor]
    [ProducesResponseType<AlarmService.AlarmCounts>(StatusCodes.Status200OK)]
    public async Task<IResult> CountAsync([FromQuery] string? level, [FromQuery] string? subsystem,
        CancellationToken cancellationToken)
    {
        return await counts.CountAsync(new(Level: level, Subsystem: subsystem),
            await access.VisibleSubsystemsAsync(User, cancellationToken), VisitorPrincipal.Is(User), cancellationToken).ToHttpAsync();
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
        return await acknowledgements.AcknowledgeAsync(id, User.Identity!.Name!,
            await access.VisibleSubsystemsAsync(User, cancellationToken), cancellationToken).ToHttpAsync();
    }

    /// <summary>全部確認的範圍；未指定子系統或等級表示不限，Through 取自則數。</summary>
    internal sealed record AcknowledgementInput(string? Subsystem, string? Level, DateTimeOffset? Through);

    /// <summary>一次確認範圍內截至指定時間的全部未確認警報，操作紀錄只留一筆。</summary>
    [HttpPost("api/alarm-acknowledgements")]
    [Authorize(Policy = AccountsModule.Control)]
    [AuditedOperation("alarm.acknowledge-all")]
    [ProducesResponseType<AlarmService.AcknowledgedAlarms>(StatusCodes.Status200OK)]
    public async Task<IResult> AcknowledgeAllAsync([FromBody] AcknowledgementInput input, CancellationToken cancellationToken)
    {
        AlarmService.Filter filter = new(Level: input.Level, Subsystem: input.Subsystem);
        if (input.Through is not DateTimeOffset through || !filter.IsValid)
        {
            return await Task.FromResult(OperationResult.Invalid).ToHttpAsync();
        }

        int acknowledged = await acknowledgements.AcknowledgeAllAsync(filter, through, User.Identity!.Name!,
            await access.VisibleSubsystemsAsync(User, cancellationToken), cancellationToken);
        HttpContext.Items[AuditedOperationAttribute.TargetKey] = input.Subsystem;
        HttpContext.Items[AuditedOperationAttribute.SummaryKey] = string.Join(' ',
            new[] { input.Level, $"{acknowledged} 則" }.Where(part => part is not null));
        return Results.Ok(new AlarmService.AcknowledgedAlarms(acknowledged));
    }
}

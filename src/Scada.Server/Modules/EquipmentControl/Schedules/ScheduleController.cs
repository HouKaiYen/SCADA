using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Modules.Accounts.Roles;
using Scada.Server.Modules.Audit;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Accounts.Visitors;

namespace Scada.Server.Modules.EquipmentControl.Schedules;

[Controller]
[Authorize]
[Route("api/control/schedules")]
internal sealed class ScheduleController(ScheduleService schedules, ScheduleCatalog catalog, RoleAccess access) : ControllerBase
{
    /// <summary>可查看的排程清單；沒有任何子系統查看權為 403。</summary>
    [HttpGet]
    [AllowViewing]
    [AllowVisitor]
    public async Task<IResult> ListAsync(CancellationToken token)
    {
        return await access.VisibleSubsystemsAsync(User, token) is { Length: 0 }
            ? Results.StatusCode(StatusCodes.Status403Forbidden)
            : Results.Ok(await catalog.ListAsync(User, token));
    }

    /// <summary>草稿未來 days 天（1–31，預設 7）的執行時間點。</summary>
    [HttpGet("{id:guid}/occurrences")]
    [AllowViewing]
    [AllowVisitor]
    public async Task<IResult> OccurrencesAsync([FromRoute] Guid id, [FromQuery] int? days, CancellationToken token)
    {
        return days is < 1 or > 31
            ? Results.BadRequest()
            : await catalog.OccurrencesAsync(id, User, days ?? 7, token);
    }

    [HttpGet("{id:guid}")]
    [AllowViewing]
    [AllowVisitor]
    public Task<IResult> GetAsync([FromRoute] Guid id, CancellationToken token)
    {
        return VisitorPrincipal.Is(User)
            ? catalog.PublishedAsync(id, User, token)
            : schedules.ExecuteAsync(id, User.Identity!.Name!, "view", 0, null, token);
    }

    [HttpPut("{id:guid}/draft")]
    [AuditedOperation("schedule.edit")]
    public Task<IResult> EditAsync([FromRoute] Guid id, [FromBody] ScheduleService.Edit edit, CancellationToken token)
    {
        return schedules.ExecuteAsync(id, User.Identity!.Name!, "edit", edit.Revision, edit.Definition, token);
    }

    /// <summary>發布草稿為新版本，成功回 201。</summary>
    [HttpPost("{id:guid}/revisions")]
    [AuditedOperation("schedule.publish")]
    public Task<IResult> PublishAsync([FromRoute] Guid id, [FromQuery] int revision, CancellationToken token)
    {
        return schedules.ExecuteAsync(id, User.Identity!.Name!, "publish", revision, null, token,
            summary => HttpContext.Items[AuditedOperationAttribute.SummaryKey] = summary);
    }

    /// <summary>啟用或停用排程，回傳更新後的排程；稽核操作名稱預設 schedule.update（未登入等未進入動作的請求），動作內依 enabled 覆寫為 schedule.enable 或 schedule.disable。</summary>
    [HttpPatch("{id:guid}")]
    [AuditedOperation("schedule.update")]
    public Task<IResult> SetEnabledAsync([FromRoute] Guid id, [FromQuery] int revision, [FromBody] ScheduleEnabledRequest body,
        CancellationToken token)
    {
        if (body.Enabled is not { } enabled)
        {
            return Task.FromResult(Results.BadRequest());
        }

        string operation = enabled ? "enable" : "disable";
        HttpContext.Items[AuditedOperationAttribute.RuntimeOperationKey] = "schedule." + operation;
        return schedules.ExecuteAsync(id, User.Identity!.Name!, operation, revision, null, token);
    }

    [HttpDelete("{id:guid}")]
    [AuditedOperation("schedule.delete")]
    public Task<IResult> DeleteAsync([FromRoute] Guid id, [FromQuery] int revision, CancellationToken token)
    {
        return schedules.ExecuteAsync(id, User.Identity!.Name!, "delete", revision, null, token);
    }
}

/// <summary>排程啟停的內容。</summary>
internal sealed record ScheduleEnabledRequest(bool? Enabled);

using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Modules.Audit;

namespace Scada.Server.Modules.EquipmentControl.Schedules;

[Controller]
[Authorize]
[Route("api/control/schedules/{id:guid}")]
internal sealed class ScheduleController(ScheduleService schedules) : ControllerBase
{
    [HttpGet]
    public Task<IResult> GetAsync([FromRoute] Guid id, CancellationToken token)
    {
        return schedules.ExecuteAsync(id, User.Identity!.Name!, "view", 0, null, token);
    }

    [HttpPut("draft")]
    [AuditedOperation("schedule.edit")]
    public Task<IResult> EditAsync([FromRoute] Guid id, [FromBody] ScheduleService.Edit edit, CancellationToken token)
    {
        return schedules.ExecuteAsync(id, User.Identity!.Name!, "edit", edit.Revision, edit.Definition, token);
    }

    /// <summary>發布草稿為新版本，成功回 201。</summary>
    [HttpPost("revisions")]
    [AuditedOperation("schedule.publish")]
    public Task<IResult> PublishAsync([FromRoute] Guid id, [FromQuery] int revision, CancellationToken token)
    {
        return schedules.ExecuteAsync(id, User.Identity!.Name!, "publish", revision, null, token);
    }

    /// <summary>啟用或停用排程，回傳更新後的排程；稽核操作名稱預設 schedule.update（未登入等未進入動作的請求），動作內依 enabled 覆寫為 schedule.enable 或 schedule.disable。</summary>
    [HttpPatch]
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

    [HttpDelete]
    [AuditedOperation("schedule.delete")]
    public Task<IResult> DeleteAsync([FromRoute] Guid id, [FromQuery] int revision, CancellationToken token)
    {
        return schedules.ExecuteAsync(id, User.Identity!.Name!, "delete", revision, null, token);
    }
}

/// <summary>排程啟停的內容。</summary>
internal sealed record ScheduleEnabledRequest(bool? Enabled);

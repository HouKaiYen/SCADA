using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Modules.Audit;

namespace Scada.Server.Modules.EquipmentControl.Schedules;

[Controller]
[Authorize]
[Route("api/control/schedules/{id:guid}")]
internal sealed class ScheduleController(ScheduleManagement schedules) : ControllerBase
{
    [HttpGet]
    public Task<IResult> GetAsync([FromRoute] Guid id, CancellationToken token)
    {
        return schedules.ExecuteAsync(id, User.Identity!.Name!, "view", 0, null, token);
    }

    [HttpPut("draft")]
    [AuditedOperation("schedule.edit")]
    public Task<IResult> EditAsync([FromRoute] Guid id, [FromBody] ScheduleManagement.Edit edit, CancellationToken token)
    {
        return schedules.ExecuteAsync(id, User.Identity!.Name!, "edit", edit.Revision, edit.Definition, token);
    }

    [HttpPost("publish")]
    [AuditedOperation("schedule.publish")]
    public Task<IResult> PublishAsync([FromRoute] Guid id, [FromQuery] int revision, CancellationToken token)
    {
        return schedules.ExecuteAsync(id, User.Identity!.Name!, "publish", revision, null, token);
    }

    [HttpPost("enable")]
    [AuditedOperation("schedule.enable")]
    public Task<IResult> EnableAsync([FromRoute] Guid id, [FromQuery] int revision, CancellationToken token)
    {
        return schedules.ExecuteAsync(id, User.Identity!.Name!, "enable", revision, null, token);
    }

    [HttpPost("disable")]
    [AuditedOperation("schedule.disable")]
    public Task<IResult> DisableAsync([FromRoute] Guid id, [FromQuery] int revision, CancellationToken token)
    {
        return schedules.ExecuteAsync(id, User.Identity!.Name!, "disable", revision, null, token);
    }

    [HttpDelete]
    [AuditedOperation("schedule.delete")]
    public Task<IResult> DeleteAsync([FromRoute] Guid id, [FromQuery] int revision, CancellationToken token)
    {
        return schedules.ExecuteAsync(id, User.Identity!.Name!, "delete", revision, null, token);
    }
}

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

    [HttpPost("{operation:regex(^(publish|enable|disable)$)}")]
    [AuditedOperation("schedule.change")]
    public Task<IResult> ChangeAsync([FromRoute] Guid id, [FromRoute] string operation, [FromQuery] int revision,
        CancellationToken token)
    {
        return schedules.ExecuteAsync(id, User.Identity!.Name!, operation.ToLowerInvariant(), revision, null, token);
    }

    [HttpDelete]
    [AuditedOperation("schedule.delete")]
    public Task<IResult> DeleteAsync([FromRoute] Guid id, [FromQuery] int revision, CancellationToken token)
    {
        return schedules.ExecuteAsync(id, User.Identity!.Name!, "delete", revision, null, token);
    }
}

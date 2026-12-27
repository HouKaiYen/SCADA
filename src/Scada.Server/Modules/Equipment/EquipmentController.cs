using Scada.Server.Modules.Equipment.Placements;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Api;
using Scada.Server.Modules.EditLocks;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Accounts.Roles;
using Scada.Server.Modules.Audit;

namespace Scada.Server.Modules.Equipment;

[Controller]
[Route("api/equipment")]
internal sealed class EquipmentController(EquipmentService equipment, EquipmentReader reader,
    EquipmentPlacementService placements, EditLockService locks, RoleAccess access) : ControllerBase
{
    [HttpGet]
    [Authorize]
    public async Task<IResult> ListAsync([FromQuery] string? subsystem, [FromQuery] Guid? page, CancellationToken token)
    {
        return await reader.ListAsync(subsystem, page, await access.VisibleSubsystemsAsync(User, token), token)
            .ToHttpAsync();
    }

    [HttpPost]
    [Authorize(Policy = AccountsModule.Import)]
    [AuditedOperation("equipment.create", "equipment")]
    public Task<IResult> CreateAsync([FromBody] EquipmentService.Create input, CancellationToken token)
    {
        return equipment.CreateAsync(input, token).ToHttpAsync();
    }

    [HttpPut("{id:guid}")]
    [Authorize(Policy = AccountsModule.Import)]
    [AuditedOperation("equipment.update")]
    public async Task<IResult> UpdateAsync([FromRoute] Guid id, [FromBody] EquipmentService.Edit input, CancellationToken token)
    {
        return locks.Guard(EditLockKey.Equipment(id), this) ?? await equipment.UpdateAsync(id, input, token).ToHttpAsync();
    }

    [HttpPut("{id:guid}/placements")]
    [Authorize(Policy = AccountsModule.Import)]
    [AuditedOperation("equipment.update")]
    public async Task<IResult> ReplacePlacementsAsync([FromRoute] Guid id, [FromBody] PlacementsInput input,
        CancellationToken token)
    {
        return locks.Guard(EditLockKey.Equipment(id), this) ?? await placements.ReplaceEquipmentAsync(id, input, token).ToHttpAsync();
    }

    [HttpDelete("{id:guid}")]
    [Authorize(Policy = AccountsModule.Import)]
    [AuditedOperation("equipment.delete")]
    public async Task<IResult> DeleteAsync([FromRoute] Guid id, CancellationToken token)
    {
        return locks.Guard(EditLockKey.Equipment(id), this) ?? await equipment.DeleteAsync(id, token).ToHttpAsync();
    }
}

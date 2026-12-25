using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Api;
using Scada.Server.Modules.EditLocks;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Audit;

namespace Scada.Server.Modules.Equipment;

[Controller]
[Route("api/equipment/{id:guid}/points")]
[Authorize(Policy = AccountsModule.Import)]
internal sealed class EquipmentPointController(EquipmentPointService points, EquipmentPlacementService placements,
    EditLockService locks) : ControllerBase
{
    [HttpGet]
    public Task<IResult> GetAsync([FromRoute] Guid id, CancellationToken token)
    {
        return points.GetAsync(id, token).ToHttpAsync();
    }

    [HttpPost("/api/equipment/{id:guid}/point-previews")]
    public Task<IResult> PreviewAsync([FromRoute] Guid id, [FromBody] PublishInput input, CancellationToken token)
    {
        return points.PreviewAsync(id, input, token).ToHttpAsync();
    }

    [HttpPut]
    [AuditedOperation("equipment.points.publish")]
    public async Task<IResult> PublishAsync([FromRoute] Guid id, [FromBody] PublishInput input, CancellationToken token)
    {
        return locks.Guard(EditLockKey.Equipment(id), this) ?? await points.PublishAsync(id, input, token).ToHttpAsync();
    }

    [HttpPut("{pointId:guid}/placements")]
    [AuditedOperation("equipment.points.publish")]
    public async Task<IResult> ReplacePlacementsAsync([FromRoute] Guid id, [FromRoute] Guid pointId,
        [FromBody] PlacementsInput input, CancellationToken token)
    {
        return locks.Guard(EditLockKey.Equipment(id), this) ?? await placements.ReplacePointAsync(id, pointId, input, token).ToHttpAsync();
    }
}

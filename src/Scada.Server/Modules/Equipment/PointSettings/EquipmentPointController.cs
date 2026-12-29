using Scada.Server.Modules.Equipment.Placements;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Api;
using Scada.Server.Modules.EditLocks;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Audit;

namespace Scada.Server.Modules.Equipment.PointSettings;

[Controller]
[Route("api/equipment/{id:guid}/points")]
[Authorize(Policy = AccountsModule.Import)]
internal sealed class EquipmentPointController(EquipmentPointService points, EquipmentPointReader reader,
    EquipmentPlacementService placements, EditLockService locks) : ControllerBase
{
    /// <summary>全部設備的點位；工程畫面開啟時一次讀完。</summary>
    [HttpGet("/api/equipment/points")]
    public Task<IResult> ListAsync(CancellationToken token)
    {
        return reader.ListAsync(token).ToHttpAsync();
    }

    [HttpGet]
    public Task<IResult> GetAsync([FromRoute] Guid id, CancellationToken token)
    {
        return reader.GetAsync(id, token).ToHttpAsync();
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

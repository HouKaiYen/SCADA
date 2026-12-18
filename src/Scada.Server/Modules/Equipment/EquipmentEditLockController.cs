using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Audit;

namespace Scada.Server.Modules.Equipment;

/// <summary>設備編輯登記：查詢全部、取得或續期、釋放，管理員可強制接手。分頁代號由標頭 X-Client-Id 帶入。</summary>
[Controller]
[Route("api/equipment")]
[Authorize(Policy = AccountsModule.Import)]
internal sealed class EquipmentEditLockController(EquipmentEditLockService locks) : ControllerBase
{
    [HttpGet("locks")]
    public IResult List()
    {
        return Results.Ok(locks.List().Select(EquipmentEditLockResponse.Describe));
    }

    [HttpPut("{id:guid}/lock")]
    public IResult Claim([FromRoute] Guid id)
    {
        EditLockResult result = locks.Claim(id, User.Identity!.Name!, Request.ClientOf());
        return result.Held ? EquipmentEditLockResponse.Held(result.Holder) : EquipmentEditLockResponse.LockedBy(result.Holder);
    }

    [HttpDelete("{id:guid}/lock")]
    public IResult Release([FromRoute] Guid id)
    {
        locks.Release(id, User.Identity!.Name!, Request.ClientOf());
        return Results.NoContent();
    }

    [HttpPost("{id:guid}/lock/takeover")]
    [Authorize(Roles = AccountsModule.Administrator)]
    [AuditedOperation("equipment.lock.takeover")]
    public IResult TakeOver([FromRoute] Guid id)
    {
        return EquipmentEditLockResponse.Held(locks.TakeOver(id, User.Identity!.Name!, Request.ClientOf()).Holder);
    }
}

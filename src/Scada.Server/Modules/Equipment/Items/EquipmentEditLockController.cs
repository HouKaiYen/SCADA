using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Modules.EditLocks;
using Scada.Server.Modules.Accounts;

namespace Scada.Server.Modules.Equipment.Items;

/// <summary>設備編輯登記：查詢全部、取得或續期、釋放，管理員可強制接手。分頁代號由標頭 X-Client-Id 帶入。</summary>
[Controller]
[Route("api/equipment")]
[Authorize(Policy = AccountsModule.Import)]
internal sealed class EquipmentEditLockController(EditLockService locks) : ControllerBase
{
    [HttpGet("locks")]
    public IResult List()
    {
        return Results.Ok(locks.List(EditLockKind.Equipment).Select(EditLockResponse.Describe));
    }

    [HttpPut("{id:guid}/lock")]
    public IResult Claim([FromRoute] Guid id, [FromBody] EquipmentLockClaimRequest? body = null)
    {
        return locks.ClaimOrTakeOver(EditLockKey.Equipment(id), this, body?.Takeover == true,
            "equipment.lock.takeover");
    }

    [HttpDelete("{id:guid}/lock")]
    public IResult Release([FromRoute] Guid id)
    {
        locks.Release(EditLockKey.Equipment(id), User.Identity!.Name!, Request.ClientOf());
        return Results.NoContent();
    }
}

/// <summary>取得設備編輯鎖的內容；省略或 takeover 為 false 為一般取得，true 為強制接手。</summary>
internal sealed record EquipmentLockClaimRequest(bool Takeover = false);

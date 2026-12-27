using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.EditLocks;

namespace Scada.Server.Modules.Graphics;

/// <summary>圖控頁面編輯登記：查詢全部、取得或續期、釋放，工程人員可強制接手。分頁代號由標頭 X-Client-Id 帶入。</summary>
[Controller]
[Route("api/subsystem-graphics")]
[Authorize(Policy = AccountsModule.Import)]
internal sealed class GraphicsEditLockController(EditLockService locks) : ControllerBase
{
    [HttpGet("locks")]
    public IResult List()
    {
        return Results.Ok(locks.List(EditLockKind.GraphicPage).Select(EditLockResponse.Describe));
    }

    [HttpPut("{subsystemId}/pages/{pageId:guid}/lock")]
    public IResult Claim([FromRoute] string subsystemId, [FromRoute] Guid pageId,
        [FromBody] GraphicsLockClaimRequest? body = null)
    {
        return locks.ClaimOrTakeOver(EditLockKey.GraphicPage(subsystemId, pageId), this, body?.Takeover == true,
            "graphics.lock.takeover");
    }

    [HttpDelete("{subsystemId}/pages/{pageId:guid}/lock")]
    public IResult Release([FromRoute] string subsystemId, [FromRoute] Guid pageId)
    {
        locks.Release(EditLockKey.GraphicPage(subsystemId, pageId), User.Identity!.Name!, Request.ClientOf());
        return Results.NoContent();
    }
}

/// <summary>取得圖控頁面編輯鎖的內容；省略或 takeover 為 false 為一般取得，true 為強制接手。</summary>
internal sealed record GraphicsLockClaimRequest(bool Takeover = false);

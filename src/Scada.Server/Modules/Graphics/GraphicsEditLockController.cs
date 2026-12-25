using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Audit;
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
        EditLockKey key = EditLockKey.GraphicPage(subsystemId, pageId);
        string user = User.Identity!.Name!;
        if (body?.Takeover != true)
        {
            EditLockResult result = locks.Claim(key, user, Request.ClientOf());
            return result.Held ? EditLockResponse.Held(result.Holder) : EditLockResponse.LockedBy(result.Holder);
        }

        // 接手只有工程人員可用；只在接手時留稽核，一般取得與續期不留。
        HttpContext.Items[AuditedOperationAttribute.RuntimeOperationKey] = "graphics.lock.takeover";
        if (!User.IsInRole(AccountsModule.Engineer))
        {
            return Results.Forbid();
        }

        return EditLockResponse.Held(locks.TakeOver(key, user, Request.ClientOf()).Holder);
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

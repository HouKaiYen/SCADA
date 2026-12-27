using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Api;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Accounts.Roles;
using Scada.Server.Modules.Audit;
using Scada.Server.Modules.EditLocks;
using Scada.Server.Modules.Graphics.Layouts;

namespace Scada.Server.Modules.Graphics;

/// <summary>子系統頁面的圖控版面與子系統的標記設定；讀取要有該子系統的「查看」授權，寫入限工程人員。
/// 也處理頁面的編輯登記（取得或續期、釋放、工程人員強制接手；分頁代號由標頭 X-Client-Id 帶入）。</summary>
[Controller]
[Route("api/subsystem-graphics/{subsystemId}")]
[Authorize]
internal sealed class SubsystemGraphicsController(SubsystemGraphicsService graphics, PointBoardService boards,
    RoleAccess access, EditLockService locks) : ControllerBase
{
    [HttpGet("pages/{pageId:guid}")]
    [AllowViewing]
    [AllowVisitor]
    public async Task<IResult> GetLayoutAsync([FromRoute] string subsystemId, [FromRoute] Guid pageId, CancellationToken token)
    {
        return await access.CanViewPageAsync(User, RoleAccess.Slug(subsystemId, pageId), token)
            ? await graphics.GetLayoutAsync(subsystemId, pageId,
                VisitorPrincipal.Is(User) ? await access.VisibleSubsystemsAsync(User, token) : null, token).ToHttpAsync()
            : Results.StatusCode(403);
    }

    [HttpPut("pages/{pageId:guid}")]
    [Authorize(Policy = AccountsModule.Import)]
    [AuditedOperation("graphics.layout-save", "graphic-page")]
    public async Task<IResult> SaveLayoutAsync([FromRoute] string subsystemId, [FromRoute] Guid pageId,
        [FromBody] SubsystemGraphicsService.LayoutInput input, CancellationToken token)
    {
        return locks.Guard(EditLockKey.GraphicPage(subsystemId, pageId), this)
            ?? await graphics.SaveLayoutAsync(subsystemId, pageId, input, token).ToHttpAsync();
    }

    [HttpGet("pages/{pageId:guid}/board")]
    [AllowViewing]
    [AllowVisitor]
    public async Task<IResult> GetBoardAsync([FromRoute] string subsystemId, [FromRoute] Guid pageId, CancellationToken token)
    {
        return await access.CanViewPageAsync(User, RoleAccess.Slug(subsystemId, pageId), token)
            ? await boards.GetAsync(subsystemId, pageId,
                VisitorPrincipal.Is(User) ? await access.VisibleSubsystemsAsync(User, token) : null, token).ToHttpAsync()
            : Results.StatusCode(403);
    }

    [HttpPut("pages/{pageId:guid}/board")]
    [Authorize(Policy = AccountsModule.Import)]
    [AuditedOperation("graphics.layout-save", "graphic-page")]
    public async Task<IResult> SaveBoardAsync([FromRoute] string subsystemId, [FromRoute] Guid pageId,
        [FromBody] PointBoardInput input, CancellationToken token)
    {
        return locks.Guard(EditLockKey.GraphicPage(subsystemId, pageId), this)
            ?? await boards.SaveAsync(subsystemId, pageId, input, token).ToHttpAsync();
    }

    [HttpGet("settings")]
    [AllowViewing]
    [AllowVisitor]
    public async Task<IResult> GetSettingsAsync([FromRoute] string subsystemId, CancellationToken token)
    {
        return await access.CanOnSubsystemAsync(User, subsystemId, RoleActions.View, token)
            ? await graphics.GetSettingsAsync(subsystemId, token).ToHttpAsync() : Results.StatusCode(403);
    }

    [HttpPut("settings")]
    [Authorize(Policy = AccountsModule.Import)]
    [AuditedOperation("graphics.settings-save", "graphic-settings")]
    public Task<IResult> SaveSettingsAsync([FromRoute] string subsystemId,
        [FromBody] SubsystemGraphicsService.SettingsInput input, CancellationToken token)
    {
        return graphics.SaveSettingsAsync(subsystemId, input, token).ToHttpAsync();
    }

    [HttpGet("~/api/subsystem-graphics/locks")]
    [Tags("GraphicsEditLock")]
    [Authorize(Policy = AccountsModule.Import)]
    public IResult ListLocks()
    {
        return Results.Ok(locks.List(EditLockKind.GraphicPage).Select(EditLockResponse.Describe));
    }

    [HttpPut("pages/{pageId:guid}/lock")]
    [Tags("GraphicsEditLock")]
    [Authorize(Policy = AccountsModule.Import)]
    public IResult ClaimLock([FromRoute] string subsystemId, [FromRoute] Guid pageId,
        [FromBody] GraphicsLockClaimRequest? body = null)
    {
        return locks.ClaimOrTakeOver(EditLockKey.GraphicPage(subsystemId, pageId), this, body?.Takeover == true,
            "graphics.lock.takeover");
    }

    [HttpDelete("pages/{pageId:guid}/lock")]
    [Tags("GraphicsEditLock")]
    [Authorize(Policy = AccountsModule.Import)]
    public IResult ReleaseLock([FromRoute] string subsystemId, [FromRoute] Guid pageId)
    {
        locks.Release(EditLockKey.GraphicPage(subsystemId, pageId), User.Identity!.Name!, Request.ClientOf());
        return Results.NoContent();
    }
}

/// <summary>取得圖控頁面編輯鎖的內容；省略或 takeover 為 false 為一般取得，true 為強制接手。</summary>
internal sealed record GraphicsLockClaimRequest(bool Takeover = false);

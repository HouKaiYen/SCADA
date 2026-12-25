using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Api;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Accounts.Roles;
using Scada.Server.Modules.Accounts.Visitors;
using Scada.Server.Modules.Audit;
using Scada.Server.Modules.EditLocks;

namespace Scada.Server.Modules.Graphics;

/// <summary>子系統頁面的圖控版面與子系統的標記設定；讀取要有該子系統的「查看」授權，寫入限工程人員。</summary>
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
}

using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Api;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Accounts.Roles;
using Scada.Server.Modules.Audit;
using Scada.Server.Modules.Cameras.Streaming;
using Scada.Server.Modules.EditLocks;

namespace Scada.Server.Modules.Cameras;

/// <summary>
/// 攝影機設定與影像；讀取要有監視的「查看」授權，來源與憑證只給工程人員。
/// 影像經 SCADA 轉發，用戶端拿不到攝影機的位址。
/// </summary>
[Controller]
[Authorize]
[Route("api/cameras")]
internal sealed class CameraController(CameraService cameras, RoleAccess access, IAuthorizationService authorization,
    EditLockService locks, CameraPlayback playback, CameraSources sources) : ControllerBase
{
    [HttpGet]
    [AllowViewing]
    public async Task<IResult> ListAsync([FromQuery] Guid pageId, CancellationToken token)
    {
        return await access.CanOnSubsystemAsync(User, CameraService.Subsystem, RoleActions.View, token)
            ? Results.Ok(await cameras.ListAsync(pageId,
                (await authorization.AuthorizeAsync(User, AccountsModule.Import)).Succeeded, token))
            : Results.StatusCode(StatusCodes.Status403Forbidden);
    }

    [HttpPut("{id:guid}")]
    [Authorize(Policy = AccountsModule.Import)]
    [AuditedOperation("camera.save")]
    public async Task<IResult> SaveAsync([FromRoute] Guid id, [FromBody] CameraInput input, CancellationToken token)
    {
        return await GuardPagesAsync(id, input.PageId, token) ?? await cameras.SaveAsync(id, input, token).ToHttpAsync();
    }

    [HttpDelete("{id:guid}")]
    [Authorize(Policy = AccountsModule.Import)]
    [AuditedOperation("camera.delete")]
    public async Task<IResult> DeleteAsync([FromRoute] Guid id, [FromQuery] int revision, CancellationToken token)
    {
        return await GuardPagesAsync(id, null, token) ?? await cameras.DeleteAsync(id, revision, token).ToHttpAsync();
    }

    /// <summary>在圖控設定的攝影機，或以電梯識別碼播放車廂監視器；要有所屬子系統的查看授權。</summary>
    [HttpGet("{id:guid}/{asset}")]
    [Tags("CameraStream")]
    [AllowViewing]
    public async Task PlayAsync([FromRoute] Guid id, [FromRoute] string asset, CancellationToken token)
    {
        string? subsystem = await sources.SubsystemOfAsync(id, token);
        if (subsystem is not null && !await access.CanOnSubsystemAsync(User, subsystem, RoleActions.View, token))
        {
            Response.StatusCode = StatusCodes.Status403Forbidden;
            return;
        }

        await playback.RelayAsync(subsystem is null ? null : MediaRelay.PathOf(id), $"/api/cameras/{id}/", asset,
            HttpContext, token);
    }

    /// <summary>主機設定 CameraVideo:Streams 中以代號對應的攝影機。</summary>
    [HttpGet("{camera}/{asset}")]
    [Tags("CameraStream")]
    [Authorize(Policy = CameraPlayback.AliasPolicy)]
    public Task PlayAliasAsync([FromRoute] string camera, [FromRoute] string asset, CancellationToken token)
    {
        return playback.RelayAsync(playback.PathOfAlias(camera), $"/api/cameras/{camera}/", asset, HttpContext, token);
    }

    /// <summary>攝影機標記屬於監視的頁面版面：原頁面與目的頁面被他人編輯時不得寫入。</summary>
    private async Task<IResult?> GuardPagesAsync(Guid cameraId, Guid? target, CancellationToken token)
    {
        Guid?[] pages = [await cameras.PageOfAsync(cameraId, token), target];
        return pages.OfType<Guid>().Distinct()
            .Select(page => locks.Guard(EditLockKey.GraphicPage(CameraService.Subsystem, page), this))
            .FirstOrDefault(blocked => blocked is not null);
    }
}

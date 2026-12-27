using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Accounts.Roles;

namespace Scada.Server.Modules.Cameras.Streaming;

/// <summary>攝影機影像；經 SCADA 轉發，用戶端拿不到攝影機的位址。</summary>
[Controller]
[Route("api/cameras")]
[Authorize]
internal sealed class CameraStreamController(CameraPlayback playback, CameraSources sources, RoleAccess access)
    : ControllerBase
{
    /// <summary>在圖控設定的攝影機，或以電梯識別碼播放車廂監視器；要有所屬子系統的查看授權。</summary>
    [HttpGet("{id:guid}/{asset}")]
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
    [Authorize(Policy = CameraPlayback.AliasPolicy)]
    public Task PlayAliasAsync([FromRoute] string camera, [FromRoute] string asset, CancellationToken token)
    {
        return playback.RelayAsync(playback.PathOfAlias(camera), $"/api/cameras/{camera}/", asset, HttpContext, token);
    }
}

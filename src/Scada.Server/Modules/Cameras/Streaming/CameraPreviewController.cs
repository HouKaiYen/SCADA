using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Api;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Audit;

namespace Scada.Server.Modules.Cameras.Streaming;

/// <summary>CameraId 有值時，沒有重新輸入的密碼沿用該攝影機（或電梯）已保存的。</summary>
internal sealed record CameraPreviewInput(VideoSourceInput? Source, Guid? CameraId);

internal sealed record CameraPreviewView(Guid Id, string PlaylistPath);

/// <summary>工程人員在儲存前預覽影像來源；由伺服器連線，不改變已儲存的設定。</summary>
[Controller]
[Authorize(Policy = AccountsModule.Import)]
[Route("api/camera-previews")]
internal sealed class CameraPreviewController(CameraPreviewService service, CameraPreviews previews,
    CameraPlayback playback) : ControllerBase
{
    [HttpPost]
    [AuditedOperation("camera.preview")]
    public async Task<IResult> OpenAsync([FromBody] CameraPreviewInput input, CancellationToken token)
    {
        CameraPreviewService.Outcome outcome = await service.OpenAsync(input, token);
        if (outcome.Invalid is { } failure)
        {
            return await Task.FromResult(OperationResult.Rejected(failure)).ToHttpAsync();
        }

        if (outcome.Id is not { } id)
        {
            return Unavailable(outcome.Unavailable!);
        }

        return Results.Ok(new CameraPreviewView(id, $"{Prefix(id)}index.m3u8"));
    }

    [HttpDelete("{id:guid}")]
    [AuditedOperation("camera.preview-close")]
    public IResult Close([FromRoute] Guid id)
    {
        service.Close(id);
        return Results.NoContent();
    }

    [HttpGet("{id:guid}/{asset}")]
    public Task PlayAsync([FromRoute] Guid id, [FromRoute] string asset, CancellationToken token)
    {
        return playback.RelayAsync(previews.IsOpen(id) ? MediaRelay.PathOf(id) : null, Prefix(id), asset, HttpContext, token);
    }

    private static string Prefix(Guid id) => $"/api/camera-previews/{id}/";

    private static IResult Unavailable(string reason) =>
        Results.Problem(detail: reason, statusCode: StatusCodes.Status503ServiceUnavailable);
}

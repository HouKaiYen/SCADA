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
internal sealed class CameraPreviewController(CameraPreviews previews, CameraSources sources, MediaRelay relay,
    CameraRelaySignal signal, CameraVideoOptions options, CameraPlayback playback) : ControllerBase
{
    [HttpPost]
    [AuditedOperation("camera.preview")]
    public async Task<IResult> OpenAsync([FromBody] CameraPreviewInput input, CancellationToken token)
    {
        ValidationFailure failure = new();
        VideoSource.Check(input.Source, options, failure);
        if (!failure.HasErrors && string.IsNullOrWhiteSpace(input.Source!.Url))
        {
            failure.Add("source.url", "請先填寫影像連結");
        }

        if (failure.HasErrors)
        {
            return await Task.FromResult(OperationResult.Rejected(failure)).ToHttpAsync();
        }

        if (options.RelayPassword is null)
        {
            return Unavailable("伺服器尚未啟用影像轉發");
        }

        string address = await sources.DraftAsync(input.Source!, input.CameraId, token);
        if (await sources.ReachesLocalAsync(address, token))
        {
            failure.Add("source.url", VideoAddress.LocalProblem);
            return await Task.FromResult(OperationResult.Rejected(failure)).ToHttpAsync();
        }

        if (previews.Open(address) is not { } id)
        {
            return Unavailable("同時預覽的影像太多，請先關閉其他預覽");
        }

        try
        {
            await relay.PutAsync(MediaRelay.PathOf(id), address, token);
        }
        catch (Exception error) when (error is HttpRequestException or OperationCanceledException)
        {
            previews.Close(id);
            return Unavailable("影像轉發程式沒有回應，請確認服務已啟動");
        }

        return Results.Ok(new CameraPreviewView(id, $"{Prefix(id)}index.m3u8"));
    }

    [HttpDelete("{id:guid}")]
    [AuditedOperation("camera.preview-close")]
    public IResult Close([FromRoute] Guid id)
    {
        previews.Close(id);
        signal.Changed();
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

namespace Scada.Server.Modules.Cameras.Streaming;

/// <summary>開啟與關閉儲存前的影像預覽：檢查來源、佔用名額、向轉發程式註冊。</summary>
internal sealed class CameraPreviewService(CameraPreviews previews, CameraSourceReader sources, MediaRelay relay,
    CameraRelaySignal signal, CameraVideoOptions options)
{
    /// <summary>三者恰有一個有值：預覽識別碼、輸入不合規定的內容，或暫時無法提供的原因。</summary>
    internal sealed record Outcome(Guid? Id = null, ValidationFailure? Invalid = null, string? Unavailable = null);

    public async Task<Outcome> OpenAsync(CameraPreviewInput input, CancellationToken token)
    {
        ValidationFailure failure = new();
        VideoSource.Check(input.Source, options, failure);
        if (!failure.HasErrors && string.IsNullOrWhiteSpace(input.Source!.Url))
        {
            failure.Add("source.url", "請先填寫影像連結");
        }

        if (failure.HasErrors)
        {
            return new(Invalid: failure);
        }

        if (options.RelayPassword is null)
        {
            return new(Unavailable: "伺服器尚未啟用影像轉發");
        }

        string address = await sources.DraftAsync(input.Source!, input.CameraId, token);
        // 伺服器代為連線，不可藉此連到伺服器本機的服務
        if (await sources.ReachesLocalAsync(address, token))
        {
            failure.Add("source.url", VideoAddress.LocalProblem);
            return new(Invalid: failure);
        }

        if (previews.Open(address) is not { } id)
        {
            return new(Unavailable: "同時預覽的影像太多，請先關閉其他預覽");
        }

        try
        {
            await relay.PutAsync(MediaRelay.PathOf(id), address, token);
        }
        catch (Exception error) when (error is HttpRequestException or OperationCanceledException)
        {
            // 沒有註冊成功的預覽要歸還名額
            previews.Close(id);
            return new(Unavailable: "影像轉發程式沒有回應，請確認服務已啟動");
        }

        return new(id);
    }

    /// <summary>關閉預覽並通知背景服務移除轉發。</summary>
    public void Close(Guid id)
    {
        previews.Close(id);
        signal.Changed();
    }
}

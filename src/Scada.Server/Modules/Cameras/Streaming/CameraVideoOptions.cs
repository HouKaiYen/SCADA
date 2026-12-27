namespace Scada.Server.Modules.Cameras.Streaming;

/// <summary>主機上的影像轉發設定（CameraVideo）。</summary>
internal sealed class CameraVideoOptions(IConfiguration configuration)
{
    /// <summary>轉發程式的控制介面，只在本機。</summary>
    public Uri ControlAddress { get; } = Local(configuration.GetValue("CameraVideo:LocalApiPort", 9997));

    /// <summary>轉發程式的播放介面，只在本機。</summary>
    public Uri PlaybackAddress { get; } = Local(configuration.GetValue("CameraVideo:LocalHlsPort", 8888));

    /// <summary>允許使用伺服器本機的影像來源（錄影軟體與 SCADA 裝在同一台時）；預設拒絕。</summary>
    public bool AllowLocalSources { get; } = configuration.GetValue("CameraVideo:AllowLocalSources", false);

    /// <summary>SCADA 登入轉發程式的密碼；未設定或不合格時為 null，不轉發影像。</summary>
    public string? RelayPassword { get; } = configuration["CameraVideo:RelayPassword"] is { Length: >= 32 and <= 128 } password
        && !password.Any(char.IsWhiteSpace) ? password : null;

    private static Uri Local(int port) => new UriBuilder(Uri.UriSchemeHttp, "127.0.0.1", port).Uri;
}

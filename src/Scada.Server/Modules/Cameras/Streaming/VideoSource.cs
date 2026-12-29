namespace Scada.Server.Modules.Cameras.Streaming;

/// <summary>Password 為 null 代表沿用已保存的密碼，空字串代表清除。</summary>
internal sealed record VideoSourceInput(string? Url, string? Username, string? Password);

/// <summary>工程人員看到的來源；密碼只回報是否已設定。</summary>
internal sealed record VideoSourceView(string? Url, string? Username, bool HasPassword);

/// <summary>影像來源；攝影機與車廂監視器共用，各自存在自己的資料列。</summary>
internal sealed class VideoSource
{
    public const int MaxUrl = 500;
    public const int MaxUsername = 128;
    private const int MaxPassword = 128;

    public string? Url { get; private set; }
    public string? Username { get; private set; }
    public string? ProtectedPassword { get; private set; }

    public VideoSourceView View() => new(Url, Username, ProtectedPassword is not null);

    public static void Check(VideoSourceInput? input, CameraVideoOptions options, ValidationFailure failure)
    {
        if (input is null)
        {
            failure.Add("source", "請提供影像來源，沒有時連結留空");
            return;
        }

        VideoAddress address = VideoAddress.Split(input.Url ?? "");
        if (address.Url.Length > MaxUrl)
        {
            failure.Add("source.url", $"連結不超過 {MaxUrl} 字");
        }
        else if (address.Url.Length > 0 && VideoAddress.Problem(address.Url, options.AllowLocalSources) is { } problem)
        {
            failure.Add("source.url", problem);
        }

        if ((address.Username ?? input.Username)?.Length > MaxUsername)
        {
            failure.Add("source.username", $"帳號不超過 {MaxUsername} 字");
        }

        if ((address.Password ?? input.Password)?.Length > MaxPassword)
        {
            failure.Add("source.password", $"密碼不超過 {MaxPassword} 字");
        }
    }

    /// <summary>套用已檢查過的內容；連結留空時憑證一併移除。</summary>
    public void Apply(VideoSourceInput input, CameraSecrets secrets)
    {
        VideoAddress address = VideoAddress.Split(input.Url ?? "");
        if (address.Url.Length == 0)
        {
            (Url, Username, ProtectedPassword) = (null, null, null);
            return;
        }

        Url = address.Url;
        Username = (address.Username ?? input.Username)?.Trim() is { Length: > 0 } username ? username : null;
        ProtectedPassword = (address.Password ?? input.Password) switch
        {
            null => ProtectedPassword,
            "" => null,
            string password => secrets.Protect(password)
        };
    }
}

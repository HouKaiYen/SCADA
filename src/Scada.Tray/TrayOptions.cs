using System.Diagnostics;
using System.ServiceProcess;
using System.Text.Json;

namespace Scada.Tray;

/// <summary>啟動參數。Open 供捷徑使用，AtLogon 供登入 Windows 時使用。</summary>
internal sealed record TrayOptions(Uri WebUrl, Uri HealthUrl, bool Open, bool AtLogon)
{
    public Uri HostStatusUrl => new(WebUrl, "/api/host-status");
    public ProcessStartInfo CreateWebLaunch() => new(WebUrl.AbsoluteUri) { UseShellExecute = true };
    public static bool TryParse(string[] arguments, out TrayOptions? options)
    {
        Uri web = new("http://127.0.0.1:5000/");
        Uri? health = null;
        bool open = false, atLogon = false;
        options = null;
        for (int index = 0; index < arguments.Length; index++)
        {
            string name = arguments[index];
            if (name == "--open")
            {
                open = true;
                continue;
            }
            if (name == "--at-logon")
            {
                atLogon = true;
                continue;
            }
            if (++index >= arguments.Length || !TryReadUrl(arguments[index], out Uri? url) || url is null)
            {
                return false;
            }

            switch (name)
            {
                case "--web-url": web = url; break;
                case "--health-url": health = url; break;
                default: return false;
            }
        }
        options = new TrayOptions(web, health ?? new Uri(web, "/api/health"), open, atLogon);
        return true;
    }

    private static bool TryReadUrl(string value, out Uri? url) =>
        Uri.TryCreate(value, UriKind.Absolute, out url)
        && (url.Scheme == Uri.UriSchemeHttps || (url.Scheme == Uri.UriSchemeHttp && url.IsLoopback))
        && !string.IsNullOrEmpty(url.Host) && string.IsNullOrEmpty(url.UserInfo);
}

/// <summary>登入 Windows 時是否顯示圖示。</summary>
internal static class TrayStartup
{
    public static string SettingPath => Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData), "SCADA", "startup", "startup.json");

    public static bool ExitsAtLogon(ServiceSnapshot service, string settingPath) =>
        service.Status is null or ServiceControllerStatus.Stopped or ServiceControllerStatus.StopPending
        && !StartsAtBoot(settingPath);

    // 檔案遺失、損毀或無法讀取時視為開啟
    private static bool StartsAtBoot(string path)
    {
        try
        {
            using JsonDocument document = JsonDocument.Parse(File.ReadAllText(path));
            return !(document.RootElement.ValueKind == JsonValueKind.Object
                && document.RootElement.TryGetProperty("startsAtBoot", out JsonElement value)
                && value.ValueKind == JsonValueKind.False);
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException or JsonException)
        {
            return true;
        }
    }
}

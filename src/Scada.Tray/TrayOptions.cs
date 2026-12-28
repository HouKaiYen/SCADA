using System.Diagnostics;

namespace Scada.Tray;

internal sealed record TrayOptions(Uri WebUrl, Uri HealthUrl)
{
    public Uri HostStatusUrl => new(WebUrl, "/api/host-status");
    public ProcessStartInfo CreateWebLaunch() => new(WebUrl.AbsoluteUri) { UseShellExecute = true };
    public static bool TryParse(string[] arguments, out TrayOptions? options)
    {
        Uri web = new("http://127.0.0.1:5000/");
        Uri? health = null;
        options = null;
        for (int index = 0; index < arguments.Length; index += 2)
        {
            if (index + 1 >= arguments.Length || !TryReadUrl(arguments[index + 1], out Uri? url) || url is null)
            {
                return false;
            }

            switch (arguments[index])
            {
                case "--web-url": web = url; break;
                case "--health-url": health = url; break;
                default: return false;
            }
        }
        options = new TrayOptions(web, health ?? new Uri(web, "/api/health"));
        return true;
    }

    private static bool TryReadUrl(string value, out Uri? url) =>
        Uri.TryCreate(value, UriKind.Absolute, out url)
        && (url.Scheme == Uri.UriSchemeHttps || (url.Scheme == Uri.UriSchemeHttp && url.IsLoopback))
        && !string.IsNullOrEmpty(url.Host) && string.IsNullOrEmpty(url.UserInfo);
}

using System.Net;
using System.Net.Sockets;
using System.Text.RegularExpressions;

namespace Scada.Server.Modules.Cameras;

/// <summary>影像連結；Url 不含帳號密碼，連結中原有的憑證拆到另外兩欄。</summary>
internal sealed partial record VideoAddress(string Url, string? Username, string? Password)
{
    /// <summary>拆出連結中的帳號密碼，避免憑證留在連結裡。</summary>
    public static VideoAddress Split(string text)
    {
        string url = text.Trim();
        Match match = Credentials().Match(url);
        if (!match.Success)
        {
            return new VideoAddress(url, null, null);
        }

        string[] parts = match.Groups["user"].Value.Split(':', 2);
        return new VideoAddress(match.Groups["scheme"].Value + match.Groups["rest"].Value,
            Uri.UnescapeDataString(parts[0]), parts.Length == 2 ? Uri.UnescapeDataString(parts[1]) : null);
    }

    /// <summary>連結不能使用的原因；正確時為 null。與前端 stream-source.ts 的檢查一致，另外拒絕伺服器本機位址。</summary>
    public static string? Problem(string url)
    {
        Match match = Address().Match(url);
        if (!match.Success)
        {
            return "連結須以 rtsp://、rtsps://、rtmp://、srt://、http:// 或 https:// 開頭";
        }

        if (url.Any(character => char.IsWhiteSpace(character) || char.IsControl(character)))
        {
            return "連結不可包含空白";
        }

        Match authority = HostAndPort().Match(match.Groups["authority"].Value);
        string host = authority.Groups["host"].Value;
        if (host.Length == 0)
        {
            return "請填寫攝影機或 NVR 的 IP 或主機名稱";
        }

        if (HostProblem(host) is { } problem)
        {
            return problem;
        }

        if (authority.Groups["port"] is { Success: true } port
            && !(ushort.TryParse(port.Value, out ushort number) && number > 0 && port.Value.All(char.IsAsciiDigit)))
        {
            return "連接埠須為 1–65535";
        }

        bool web = match.Groups["scheme"].Value.StartsWith("http", StringComparison.OrdinalIgnoreCase);
        string path = match.Groups["rest"].Value.Split('?', '#')[0];
        return web && !path.EndsWith(".m3u8", StringComparison.OrdinalIgnoreCase)
            ? "HLS 連結須指向 .m3u8 播放清單"
            : null;
    }

    /// <summary>伺服器本機與鏈路本機位址；允許連線會讓攝影機設定可以探測伺服器自己的服務。</summary>
    public static bool IsLocal(IPAddress address)
    {
        IPAddress actual = address.IsIPv4MappedToIPv6 ? address.MapToIPv4() : address;
        return IPAddress.IsLoopback(actual) || actual.Equals(IPAddress.Any) || actual.Equals(IPAddress.IPv6Any)
            || actual.IsIPv6LinkLocal
            || (actual.AddressFamily == AddressFamily.InterNetwork && actual.GetAddressBytes() is [0, ..] or [169, 254, ..]);
    }

    private static string? HostProblem(string host)
    {
        const string local = "不可使用伺服器本機的位址";
        bool numeric = NumericHost().IsMatch(host);
        if (numeric || host[0] == '[')
        {
            // 四段以外的寫法（例如 192.168.1）解析後會是另一個位址，一律不接受
            return (numeric && host.Split('.').Length != 4) || !IPAddress.TryParse(host.Trim('[', ']'), out IPAddress? address)
                ? "IP 位址不正確"
                : IsLocal(address) ? local : null;
        }

        return !HostName().IsMatch(host) ? "主機名稱不正確"
            : host.TrimEnd('.').Equals("localhost", StringComparison.OrdinalIgnoreCase) ? local
            : null;
    }

    [GeneratedRegex(@"^(?<scheme>[a-z]+://)(?<user>[^/]*)@(?<rest>[^/@]*(/.*)?)$", RegexOptions.IgnoreCase)]
    private static partial Regex Credentials();

    [GeneratedRegex(@"^(?<scheme>rtsps?|rtmp|srt|https?)://(?<authority>[^/?#]*)(?<rest>.*)$",
        RegexOptions.IgnoreCase | RegexOptions.Singleline)]
    private static partial Regex Address();

    [GeneratedRegex(@"^(?<host>\[[\da-f:.]+\]|[^:]*)(:(?<port>.*))?$", RegexOptions.IgnoreCase)]
    private static partial Regex HostAndPort();

    [GeneratedRegex(@"^[\d.]+$")]
    private static partial Regex NumericHost();

    [GeneratedRegex(@"^[a-z\d]([a-z\d.-]*[a-z\d])?\.?$", RegexOptions.IgnoreCase)]
    private static partial Regex HostName();
}

using System.Net;
using System.Net.Sockets;
using System.Text.RegularExpressions;

namespace Scada.Server.Modules.Cameras.Streaming;

/// <summary>影像連結；Url 不含帳號密碼，連結中原有的憑證拆到另外兩欄。</summary>
internal sealed partial record VideoAddress(string Url, string? Username, string? Password)
{
    public const string LocalProblem = "不可使用伺服器本機的位址";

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
    public static string? Problem(string url, bool allowLocal = false)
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

        if (HostProblem(host, allowLocal) is { } problem)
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

    /// <summary>轉發程式連線用的完整連結。SRT 沒有帳號密碼欄位，憑證由連結參數提供。</summary>
    public static string WithCredentials(string url, string? username, string? password)
    {
        if (username is null || url.StartsWith("srt:", StringComparison.OrdinalIgnoreCase))
        {
            return url;
        }

        string user = Uri.EscapeDataString(username) + (password is null ? "" : ":" + Uri.EscapeDataString(password));
        return url.Insert(url.IndexOf("://", StringComparison.Ordinal) + 3, user + "@");
    }

    /// <summary>影像來源的主機與連接埠；SRT 使用 UDP，無法以連線判斷。</summary>
    public static (string Host, int Port)? TcpTarget(string url)
    {
        Uri address = new(url);
        int port = address.Port > 0 ? address.Port : address.Scheme.ToLowerInvariant() switch
        {
            "rtsp" => 554,
            "rtsps" => 322,
            "rtmp" => 1935,
            _ => 0
        };
        return port == 0 || address.Scheme.Equals("srt", StringComparison.OrdinalIgnoreCase) ? null : (address.DnsSafeHost, port);
    }

    /// <summary>伺服器本機與鏈路本機位址；允許連線會讓攝影機設定可以探測伺服器自己的服務。</summary>
    public static bool IsLocal(IPAddress address)
    {
        IPAddress actual = address.IsIPv4MappedToIPv6 ? address.MapToIPv4() : address;
        return IPAddress.IsLoopback(actual) || actual.Equals(IPAddress.Any) || actual.Equals(IPAddress.IPv6Any)
            || actual.IsIPv6LinkLocal
            || (actual.AddressFamily == AddressFamily.InterNetwork && actual.GetAddressBytes() is [0, ..] or [169, 254, ..]);
    }

    private static string? HostProblem(string host, bool allowLocal)
    {
        string? local = allowLocal ? null : LocalProblem;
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

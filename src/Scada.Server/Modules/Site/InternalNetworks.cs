using System.Net;
using System.Net.Sockets;
using System.Text.RegularExpressions;

namespace Scada.Server.Modules.Site;

/// <summary>免登入查看的內部網段與排除位址；只接受 IPv4 的 /8 到 /32。</summary>
internal sealed partial class InternalNetworks
{
    private const int ShortestPrefix = 8;

    /// <summary>整理成「網路位址/前綴」；單一位址視為 /32。格式不符時回傳 null。</summary>
    public static string? Normalize(string? text)
    {
        Match match = NetworkText().Match(text?.Trim() ?? "");
        if (!match.Success || !IPAddress.TryParse(match.Groups[1].Value, out IPAddress? address)
            || address.AddressFamily != AddressFamily.InterNetwork)
        {
            return null;
        }

        int prefix = match.Groups[2].Success ? int.Parse(match.Groups[2].Value, System.Globalization.CultureInfo.InvariantCulture) : 32;
        if (prefix is < ShortestPrefix or > 32)
        {
            return null;
        }

        byte[] bytes = address.GetAddressBytes();
        for (int bit = prefix; bit < 32; bit++)
        {
            bytes[bit / 8] &= (byte)~(0x80 >> (bit % 8));
        }
        return $"{new IPAddress(bytes)}/{prefix}";
    }

    // 每一段為 0 到 255 且不帶前導零：IPAddress 會把前導零當成八進位，避免存入與輸入不同的位址。
    [GeneratedRegex(@"^((?:(?:25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9]?[0-9])\.){3}(?:25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9]?[0-9]))(?:/([0-9]{1,2}))?$",
        RegexOptions.CultureInvariant)]
    private static partial Regex NetworkText();
}

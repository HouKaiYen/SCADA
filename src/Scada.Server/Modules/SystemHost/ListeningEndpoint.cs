using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using Microsoft.AspNetCore.Http;

namespace Scada.Server.Modules.SystemHost;

/// <summary>其他電腦開啟畫面要用的通訊協定、連接埠與內部位址。</summary>
internal sealed record ListeningEndpoint(string Scheme, int Port, IReadOnlyList<string> InternalAddresses)
{
    /// <summary>
    /// 依伺服器實際監聽的位址決定：優先用 HTTPS。只有接受其他電腦連入的 HTTPS 才列出內部位址，
    /// 並排除回送、自動配置與不在核准內部網段的位址。
    /// </summary>
    public static ListeningEndpoint Describe(IEnumerable<string> listening, IEnumerable<IPAddress> interfaces,
        Func<IPAddress, bool> approved)
    {
        BindingAddress? chosen = listening.Select(BindingAddress.Parse)
            .OrderByDescending(address => address.Scheme == Uri.UriSchemeHttps)
            .ThenBy(IsLoopback)
            .FirstOrDefault();
        if (chosen is null)
        {
            return new(Uri.UriSchemeHttp, 0, []);
        }

        IEnumerable<IPAddress> reachable = [];
        if (chosen.Scheme == Uri.UriSchemeHttps && !IsLoopback(chosen))
        {
            bool specific = IPAddress.TryParse(chosen.Host.Trim('[', ']'), out IPAddress? bound)
                && !bound.Equals(IPAddress.Any) && !bound.Equals(IPAddress.IPv6Any);
            reachable = interfaces.Where(address => !specific || address.Equals(bound));
        }

        return new(chosen.Scheme, chosen.Port, [.. reachable
            .Where(address => address.AddressFamily == AddressFamily.InterNetwork && !IPAddress.IsLoopback(address)
                && !IsAutomatic(address) && approved(address))
            .Select(address => address.ToString())
            .Distinct()]);
    }

    /// <summary>主機目前啟用中網路介面的位址。</summary>
    public static IEnumerable<IPAddress> Interfaces() => NetworkInterface.GetAllNetworkInterfaces()
        .Where(item => item.OperationalStatus == OperationalStatus.Up)
        .SelectMany(item => item.GetIPProperties().UnicastAddresses)
        .Select(item => item.Address);

    private static bool IsLoopback(BindingAddress address) =>
        address.Host.Equals("localhost", StringComparison.OrdinalIgnoreCase)
        || IPAddress.TryParse(address.Host.Trim('[', ']'), out IPAddress? parsed) && IPAddress.IsLoopback(parsed);

    private static bool IsAutomatic(IPAddress address) => address.GetAddressBytes() is [169, 254, ..];
}

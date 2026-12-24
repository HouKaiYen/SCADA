using System.Net;
using System.Security.Cryptography;
using System.Text;
using Microsoft.Extensions.Primitives;

namespace Scada.Server.Deployment;

internal sealed class LoopbackProxyAccess(IPAddress publicIp, string proxyKey)
{
    internal const string KeyHeader = "X-Scada-Proxy-Key";
    private readonly byte[] key = Encoding.UTF8.GetBytes(proxyKey);

    public bool TryApply(HttpContext context, DeploymentAccess access)
    {
        IHeaderDictionary headers = context.Request.Headers;
        IPAddress? peer = context.Connection.RemoteIpAddress;
        if (peer is null || !IPAddress.Loopback.Equals(Normalize(peer))
            || !TryGetSingle(headers, KeyHeader, out string? suppliedKey)
            || suppliedKey!.Length != proxyKey.Length
            || !CryptographicOperations.FixedTimeEquals(key, Encoding.UTF8.GetBytes(suppliedKey))
            || !TryGetSingle(headers, "X-Forwarded-For", out string? source)
            || !IPAddress.TryParse(source, out IPAddress? client)
            || IPAddress.IsLoopback(Normalize(client))
            || !TryGetSingle(headers, "X-Forwarded-Proto", out string? scheme) || scheme != "https"
            || !IPAddress.TryParse(context.Request.Host.Host.Trim('[', ']'), out IPAddress? requestedIp)
            || !publicIp.Equals(requestedIp) || context.Request.Host.Port is not (null or 443)
            || !access.Allows(client, context.Request.Host.Host, true, false))
        {
            return false;
        }

        headers.Remove(KeyHeader);
        headers.Remove("X-Forwarded-For");
        headers.Remove("X-Forwarded-Proto");
        context.Connection.RemoteIpAddress = Normalize(client);
        context.Request.Scheme = "https";
        RequestOrigin.MarkExternal(context);
        return true;
    }

    private static bool TryGetSingle(IHeaderDictionary headers, string name, out string? value)
    {
        StringValues values = headers[name];
        value = values.Count == 1 ? values[0] : null;
        return !string.IsNullOrEmpty(value) && !value.Contains(',');
    }

    private static IPAddress Normalize(IPAddress address) => address.IsIPv4MappedToIPv6 ? address.MapToIPv4() : address;
}

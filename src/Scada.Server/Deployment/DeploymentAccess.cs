using System.Net;
using Npgsql;

namespace Scada.Server.Deployment;

internal sealed class DeploymentAccess
{
    private static readonly string[] ForwardingHeaders =
    [
        "Forwarded", "X-Forwarded-For", "X-Forwarded-Proto", "X-Forwarded-Host", "X-Forwarded-Prefix",
        "X-Original-For", "X-Original-Proto", "X-Original-Host", "X-Original-Prefix"
    ];

    private readonly IPNetwork[] approvedNetworks;

    public DeploymentAccess(IEnumerable<string?> values)
    {
        List<IPNetwork> networks = [];
        foreach (string? value in values)
        {
            if (!IPNetwork.TryParse(value, out IPNetwork network))
            {
                throw new InvalidOperationException("Deployment:AllowedNetworks must contain valid CIDR ranges.");
            }
            networks.Add(network);
        }
        approvedNetworks = networks.ToArray();
    }

    public void Apply(WebApplication app, LoopbackProxyAccess? proxy = null)
    {
        app.Use(async (context, next) =>
        {
            bool forwarded = ForwardingHeaders.Any(context.Request.Headers.ContainsKey);
            bool allowed;
            if (proxy is null)
            {
                allowed = !context.Request.Headers.ContainsKey(LoopbackProxyAccess.KeyHeader)
                    && Allows(context.Connection.RemoteIpAddress, context.Request.Host.Host, context.Request.IsHttps, forwarded);
            }
            else if (forwarded || context.Request.Headers.ContainsKey(LoopbackProxyAccess.KeyHeader))
            {
                allowed = !ForwardingHeaders.Any(name => name is not ("X-Forwarded-For" or "X-Forwarded-Proto")
                    && context.Request.Headers.ContainsKey(name)) && proxy.TryApply(context, this);
            }
            else
            {
                allowed = context.Connection.RemoteIpAddress is { } peer
                    && IPAddress.IsLoopback(peer.IsIPv4MappedToIPv6 ? peer.MapToIPv4() : peer)
                    && IsLocalHost(context.Request.Host.Host);
            }

            if (!allowed)
            {
                context.Response.StatusCode = StatusCodes.Status403Forbidden;
                return;
            }
            await next(context);
        });
    }

    internal bool Allows(IPAddress? remote, string host, bool https, bool forwarded)
    {
        if (remote is null || forwarded)
        {
            return false;
        }

        IPAddress address = remote.IsIPv4MappedToIPv6 ? remote.MapToIPv4() : remote;
        if (IPAddress.IsLoopback(address) && IsLocalHost(host))
        {
            return true;
        }

        return https && Approves(address);
    }

    /// <summary>位址是否在核准的內部網段。</summary>
    internal bool Approves(IPAddress address) => approvedNetworks.Any(network => network.Contains(address));

    internal static string RequireLocalDatabase(string connectionString)
    {
        NpgsqlConnectionStringBuilder parsed = new(connectionString);
        if (parsed.Host is not string host || !IsLocalHost(host))
        {
            throw new InvalidOperationException("SCADA PostgreSQL must be configured on the local host.");
        }
        return connectionString;
    }

    private static bool IsLocalHost(string host) =>
        host.Equals("localhost", StringComparison.OrdinalIgnoreCase)
        || IPAddress.TryParse(host.Trim('[', ']'), out IPAddress? address)
            && IPAddress.IsLoopback(address.IsIPv4MappedToIPv6 ? address.MapToIPv4() : address);
}

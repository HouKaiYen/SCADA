using System.Net;
using Microsoft.AspNetCore.Http;
using Scada.Server.Deployment;

namespace Scada.Server.Tests.Deployment;

public sealed class DeploymentAccessTests
{
    private const string ProxyKey = "xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx";

    [Fact]
    public void HttpsApprovedSubnetsTrustedProxyAndLocalPostgres()
    {
        DeploymentAccess access = new(["192.0.2.0/24", "2001:db8:1::/48"]);
        Assert.True(access.Allows(IPAddress.Parse("192.0.2.21"), "scada.invalid", true, false),
            "Approved HTTPS subnet was denied.");
        Assert.True(access.Allows(IPAddress.Parse("::ffff:192.0.2.21"), "scada.invalid", true, false),
            "IPv4-mapped peer was denied.");
        Assert.True(!access.Allows(IPAddress.Parse("192.0.2.21"), "scada.invalid", false, false),
            "Remote HTTP was allowed.");
        Assert.True(!access.Allows(IPAddress.Parse("198.51.100.21"), "scada.invalid", true, false),
            "Unapproved subnet was allowed.");
        Assert.True(!access.Allows(IPAddress.Loopback, "localhost", false, true),
            "Forwarding headers bypassed the local listener policy.");
        Assert.True(access.Allows(IPAddress.IPv6Loopback, "[::1]", false, false), "Local maintenance connection was denied.");
        Assert.True(!access.Allows(IPAddress.Loopback, "scada.invalid", false, false),
            "A non-local host bypassed the local listener policy.");

        LoopbackProxyAccess proxy = new(IPAddress.Parse("203.0.113.5"), ProxyKey);
        DefaultHttpContext proxyRequest = ValidProxyRequest();
        Assert.True(proxy.TryApply(proxyRequest, access) && proxyRequest.Request.IsHttps
            && proxyRequest.Connection.RemoteIpAddress!.Equals(IPAddress.Parse("192.0.2.21"))
            && !proxyRequest.Request.Headers.ContainsKey(LoopbackProxyAccess.KeyHeader),
            "Trusted proxy context was not established.");
        DefaultHttpContext forged = ValidProxyRequest();
        forged.Connection.RemoteIpAddress = IPAddress.Parse("192.0.2.21");
        Assert.True(!proxy.TryApply(forged, access), "A non-loopback peer was trusted as a proxy.");
        DefaultHttpContext wrongKey = ValidProxyRequest();
        wrongKey.Request.Headers[LoopbackProxyAccess.KeyHeader] = new string('y', 48);
        Assert.True(!proxy.TryApply(wrongKey, access), "A request with the wrong proxy key was trusted.");
        DefaultHttpContext chain = ValidProxyRequest();
        chain.Request.Headers["X-Forwarded-For"] = "192.0.2.21,198.51.100.21";
        Assert.True(!proxy.TryApply(chain, access), "A forwarding chain was accepted.");
        DefaultHttpContext unapproved = ValidProxyRequest();
        unapproved.Request.Headers["X-Forwarded-For"] = "198.51.100.21";
        Assert.True(!proxy.TryApply(unapproved, access), "An unapproved forwarded client was allowed.");

        Assert.Equal("Host=127.0.0.1;Database=scada", DeploymentAccess.RequireLocalDatabase("Host=127.0.0.1;Database=scada"));
        Assert.Throws<InvalidOperationException>(() =>
            DeploymentAccess.RequireLocalDatabase("Host=localhost,192.0.2.1;Database=scada"));
    }

    [Fact]
    public void TheExternalEntryIsMarkedSoItsAddressIsNotTrustedAsInternal()
    {
        LoopbackProxyAccess proxy = new(IPAddress.Parse("203.0.113.5"), ProxyKey);
        DefaultHttpContext forwarded = ValidProxyRequest();
        Assert.True(proxy.TryApply(forwarded, new DeploymentAccess(["192.0.2.0/24"])));
        Assert.True(RequestOrigin.SourceOf(forwarded)!.External);
    }

    [Fact]
    public void DirectRequestsUseTheConnectionAddressAndIgnoreClientHeaders()
    {
        DefaultHttpContext context = new();
        Assert.Null(RequestOrigin.SourceOf(context));
        context.Connection.RemoteIpAddress = IPAddress.Parse("::ffff:198.51.100.21");
        context.Request.Headers["X-Forwarded-For"] = "192.168.1.20";
        context.Request.Headers["X-Real-IP"] = "192.168.1.20";
        Assert.Equal(new RequestSource(IPAddress.Parse("198.51.100.21"), false), RequestOrigin.SourceOf(context));
    }

    private static DefaultHttpContext ValidProxyRequest()
    {
        DefaultHttpContext context = new();
        context.Connection.RemoteIpAddress = IPAddress.Loopback;
        context.Request.Host = new HostString("203.0.113.5");
        context.Request.Headers[LoopbackProxyAccess.KeyHeader] = ProxyKey;
        context.Request.Headers["X-Forwarded-For"] = "192.0.2.21";
        context.Request.Headers["X-Forwarded-Proto"] = "https";
        return context;
    }
}

using System.Net;
using System.Security.Claims;
using Microsoft.AspNetCore.Http;
using Scada.Server.Deployment;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.SystemHost;

namespace Scada.Server.Tests.SystemHost;

// 規格 system-settings「連線資訊」與 tray-icon「主機詳細資訊的讀取範圍」。
public sealed class HostStatusTests
{
    private static readonly IPAddress[] Interfaces =
    [
        IPAddress.Loopback, IPAddress.Parse("192.168.1.10"), IPAddress.Parse("10.0.0.5"),
        IPAddress.Parse("169.254.3.4"), IPAddress.Parse("203.0.113.9"), IPAddress.IPv6Loopback,
    ];

    private static readonly DeploymentAccess Access = new(["10.0.0.0/8", "192.168.0.0/16", "169.254.0.0/16"]);

    private static ListeningEndpoint Describe(params string[] listening) =>
        ListeningEndpoint.Describe(listening, Interfaces, Access.Approves);

    [Theory]
    [InlineData("https://[::]:8443")]
    [InlineData("https://0.0.0.0:8443")]
    [InlineData("https://*:8443")]
    public void ListsEveryInternalAddressWithTheHttpsPort(string https)
    {
        ListeningEndpoint endpoint = Describe("http://127.0.0.1:5000", https);

        Assert.Equal(("https", 8443), (endpoint.Scheme, endpoint.Port));
        Assert.Equal(["192.168.1.10", "10.0.0.5"], endpoint.InternalAddresses);
    }

    [Fact]
    public void SpecificAddressListsOnlyThatAddress() =>
        Assert.Equal(["10.0.0.5"], Describe("https://10.0.0.5:443").InternalAddresses);

    [Theory]
    [InlineData("https", 50192, "http://localhost:50193", "https://localhost:50192")]
    [InlineData("http", 5380, "http://127.0.0.1:5380")]
    // 沒有 HTTPS 時其他電腦無法連入
    [InlineData("http", 80, "http://[::]:80")]
    public void ListsNoInternalAddressWhenTheNetworkCannotConnect(string scheme, int port, params string[] listening)
    {
        ListeningEndpoint endpoint = Describe(listening);

        Assert.Equal((scheme, port), (endpoint.Scheme, endpoint.Port));
        Assert.Empty(endpoint.InternalAddresses);
    }

    [Theory]
    [InlineData("127.0.0.1", false, null, false, true)]
    [InlineData("::1", false, null, false, true)]
    // 其他電腦與外部入口未登入時拒絕
    [InlineData("192.168.1.20", false, null, false, false)]
    [InlineData("127.0.0.1", true, null, false, false)]
    // 帶著到期或其他角色的登入時不視為本機免登入讀取
    [InlineData("127.0.0.1", false, null, true, false)]
    [InlineData("127.0.0.1", false, "operator", true, false)]
    [InlineData("192.168.1.20", false, "engineer", true, true)]
    [InlineData("192.168.1.20", true, "engineer", true, true)]
    public void StatusIsReadableByEngineersAndTheHostItself(string address, bool external, string? role,
        bool cookie, bool allowed)
    {
        DefaultHttpContext context = new();
        context.Connection.RemoteIpAddress = IPAddress.Parse(address);
        if (external)
        {
            RequestOrigin.MarkExternal(context);
        }
        if (cookie)
        {
            context.Request.Headers.Cookie = $"{AccountsModule.SessionCookie}=x";
        }
        if (role is not null)
        {
            context.User = new(new ClaimsIdentity([new(ClaimTypes.Role, role)], "test"));
        }

        Assert.Equal(allowed, HostController.CanReadStatus(context));
    }

    [Fact]
    public void ReadsCleanSoftwareVersionFromServerAssembly()
    {
        string version = HostController.ReadVersion(typeof(HostController).Assembly);
        Assert.False(string.IsNullOrWhiteSpace(version));
        Assert.DoesNotContain('+', version);
        Assert.Equal(version, new HostController.HostStatusView(
            false, true, DateTimeOffset.UnixEpoch, [], null, "https", 443, true, new(false, null, 0, null), version).Version);
    }
}

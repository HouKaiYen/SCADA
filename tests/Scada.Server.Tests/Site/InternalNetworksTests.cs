using System.Net;
using Scada.Server.Modules.Site.PublicViewing;

namespace Scada.Server.Tests.Site;

public sealed class InternalNetworksTests
{
    [Theory]
    [InlineData("192.168.1.0/24", "192.168.1.0/24")]
    [InlineData(" 10.0.0.0/8 ", "10.0.0.0/8")]
    [InlineData("192.168.1.20", "192.168.1.20/32")]
    [InlineData("192.168.1.20/24", "192.168.1.0/24")]
    public void AcceptsIpv4NetworksAndNormalizesThem(string input, string expected)
    {
        Assert.Equal(expected, InternalNetworks.Normalize(input));
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("abc")]
    [InlineData("192.168.1")]
    [InlineData("192.168.1.300/24")]
    [InlineData("0.0.0.0/0")]
    [InlineData("10.0.0.0/7")]
    [InlineData("10.0.0.0/33")]
    [InlineData("::1/128")]
    [InlineData("192.168.01.1")]
    [InlineData("１９２.168.1.1")]
    public void RejectsOtherText(string? input)
    {
        Assert.Null(InternalNetworks.Normalize(input));
    }

    private static readonly InternalNetworks Office = new([
        new("192.168.1.0/24", false), new("10.8.0.0/16", false), new("192.168.1.1/32", true),
    ]);

    [Theory]
    [InlineData("192.168.1.20", true)]
    [InlineData("10.8.3.4", true)]
    [InlineData("::ffff:192.168.1.20", true)]
    [InlineData("127.0.0.1", true)]
    [InlineData("::1", true)]
    [InlineData("192.168.1.1", false)]
    [InlineData("::ffff:192.168.1.1", false)]
    [InlineData("192.168.2.20", false)]
    [InlineData("8.8.8.8", false)]
    [InlineData("fd00::1", false)]
    public void ExclusionsWinAndOnlyListedOrLocalAddressesAreInternal(string address, bool internalAddress)
    {
        Assert.Equal(internalAddress, Office.Contains(IPAddress.Parse(address)));
    }

    [Fact]
    public void WithoutAnInternalNetworkNobodyIsInternal()
    {
        foreach (InternalNetworks networks in (InternalNetworks[])[new([]), new([new("192.168.1.1/32", true)])])
        {
            Assert.False(networks.Contains(IPAddress.Loopback));
            Assert.False(networks.Contains(IPAddress.Parse("192.168.1.20")));
        }
    }

    [Fact]
    public void UnknownSourceIsExternalAndLoopbackCanBeExcluded()
    {
        Assert.False(Office.Contains(null));
        InternalNetworks excluded = new([new("192.168.1.0/24", false), new("127.0.0.1/32", true)]);
        Assert.False(excluded.Contains(IPAddress.Loopback));
        Assert.False(excluded.Contains(IPAddress.IPv6Loopback));
    }
}

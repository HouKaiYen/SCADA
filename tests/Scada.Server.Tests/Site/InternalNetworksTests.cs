using Scada.Server.Modules.Site;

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
}

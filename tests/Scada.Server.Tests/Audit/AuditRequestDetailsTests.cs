using Scada.Server.Modules.Audit;

namespace Scada.Server.Tests.Audit;

public sealed class AuditRequestDetailsTests
{
    [Fact]
    public void UserAgentLongerThan512IsTruncated()
    {
        string result = AuditRequestDetails.LimitUserAgent(new string('a', 600))!;

        Assert.Equal(512, result.Length);
    }

    [Fact]
    public void UserAgentWithinLimitIsKeptAndMissingBecomesNull()
    {
        Assert.Equal("Chrome", AuditRequestDetails.LimitUserAgent("Chrome"));
        Assert.Null(AuditRequestDetails.LimitUserAgent(null));
        Assert.Null(AuditRequestDetails.LimitUserAgent(""));
    }

    [Fact]
    public void LoginNameTypedByUserWinsOverAuthenticatedName()
    {
        Assert.Equal("typed", AuditRequestDetails.ChooseActor("typed", "admin"));
        Assert.Equal("admin", AuditRequestDetails.ChooseActor(null, "admin"));
        Assert.Equal("anonymous", AuditRequestDetails.ChooseActor(null, null));
    }

    [Fact]
    public void TypedLoginNameIsLimitedToColumnSafeLength()
    {
        Assert.Equal(256, AuditRequestDetails.ChooseActor(new string('x', 1000), null).Length);
    }
}

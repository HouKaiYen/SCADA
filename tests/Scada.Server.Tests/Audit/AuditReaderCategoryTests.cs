using Scada.Server.Modules.Audit;

namespace Scada.Server.Tests.Audit;

public sealed class AuditReaderCategoryTests
{
    [Theory]
    [InlineData("session", "Session")]
    [InlineData("config", "Config")]
    public void KnownCategoryIsParsed(string text, string expected)
    {
        Assert.True(AuditReader.TryParseCategory(text, out AuditReader.Category category));
        Assert.Equal(expected, category.ToString());
    }

    [Theory]
    [InlineData("")]
    [InlineData("Session")]
    [InlineData("control")]
    public void UnknownCategoryIsRejected(string text)
    {
        Assert.False(AuditReader.TryParseCategory(text, out _));
    }
}

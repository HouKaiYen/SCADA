using Scada.Server.Modules.Audit;

namespace Scada.Server.Tests.Audit;

public sealed class AuditStoreCategoryTests
{
    [Theory]
    [InlineData("session", "Session")]
    [InlineData("config", "Config")]
    public void KnownCategoryIsParsed(string text, string expected)
    {
        Assert.True(AuditStore.TryParseCategory(text, out AuditStore.Category category));
        Assert.Equal(expected, category.ToString());
    }

    [Theory]
    [InlineData("")]
    [InlineData("Session")]
    [InlineData("control")]
    public void UnknownCategoryIsRejected(string text)
    {
        Assert.False(AuditStore.TryParseCategory(text, out _));
    }
}

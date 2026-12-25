using System.Net;
using System.Text;
using Microsoft.AspNetCore.Http;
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

    private static DefaultHttpContext RequestWith(string body)
    {
        byte[] bytes = Encoding.UTF8.GetBytes(body);
        DefaultHttpContext context = new();
        context.Request.Body = new MemoryStream(bytes);
        context.Request.ContentLength = bytes.Length;
        return context;
    }

    [Fact]
    public async Task RejectedLoginBodyYieldsTypedUsernameAndLeavesBodyReadable()
    {
        DefaultHttpContext context = RequestWith("{\"username\":\"typed-user\",\"password\":\"Secret-1\"}");

        string? name = await AuditRequestDetails.ReadLoginNameAsync(context.Request, CancellationToken.None);

        Assert.Equal("typed-user", name);
        Assert.Equal(0, context.Request.Body.Position);
    }

    [Theory]
    [InlineData("not json")]
    [InlineData("[]")]
    [InlineData("{\"password\":\"x\"}")]
    [InlineData("{\"username\":5}")]
    public async Task RejectedLoginBodyWithoutUsernameYieldsNull(string body)
    {
        Assert.Null(await AuditRequestDetails.ReadLoginNameAsync(RequestWith(body).Request, CancellationToken.None));
    }

    [Fact]
    public async Task OversizedLoginBodyIsNotRead()
    {
        string body = "{\"username\":\"" + new string('a', AuditRequestDetails.LoginBodyLimit) + "\"}";

        Assert.Null(await AuditRequestDetails.ReadLoginNameAsync(RequestWith(body).Request, CancellationToken.None));
    }

    [Fact]
    public void SourceIpIgnoresForwardedForHeader()
    {
        DefaultHttpContext context = new();
        context.Connection.RemoteIpAddress = IPAddress.Parse("192.0.2.10");
        context.Request.Headers["X-Forwarded-For"] = "203.0.113.9";

        Assert.Equal("192.0.2.10", AuditRequestDetails.SourceIpOf(context));
    }

    [Fact]
    public void SourceIpUnwrapsIpv4MappedAddress()
    {
        DefaultHttpContext context = new();
        context.Connection.RemoteIpAddress = IPAddress.Parse("::ffff:192.0.2.10");

        Assert.Equal("192.0.2.10", AuditRequestDetails.SourceIpOf(context));
    }
}

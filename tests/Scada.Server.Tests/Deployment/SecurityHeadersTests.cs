using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.DependencyInjection;
using Scada.Server.Deployment;

namespace Scada.Server.Tests.Deployment;

public sealed class SecurityHeadersTests
{
    [Fact]
    public async Task EveryResponseForbidsInjectedScriptsAndFraming()
    {
        ApplicationBuilder app = new(new ServiceCollection().BuildServiceProvider());
        app.UseSecurityHeaders();
        app.Run(static context =>
        {
            context.Response.StatusCode = StatusCodes.Status404NotFound;
            return Task.CompletedTask;
        });
        DefaultHttpContext context = new();

        await app.Build()(context);

        string[] policy = context.Response.Headers.ContentSecurityPolicy.ToString().Split("; ");
        // 行內程式與 eval 都不執行
        Assert.Contains("script-src 'self'", policy);
        Assert.Contains("object-src 'none'", policy);
        Assert.Contains("frame-ancestors 'none'", policy);
        Assert.Equal("nosniff", context.Response.Headers.XContentTypeOptions);
        Assert.Equal("same-origin", context.Response.Headers["Referrer-Policy"]);
    }
}

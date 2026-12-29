using Microsoft.AspNetCore.Builder;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Scada.Server.Hosting;

namespace Scada.Server.Tests.Hosting;

public sealed class LoggingDefaultsTests
{
    private const string Queries = "Microsoft.EntityFrameworkCore.Database.Command";

    [Theory]
    [InlineData(null, false)]
    [InlineData("Information", true)]
    public void QueriesAreLoggedOnlyWhenTurnedOn(string? level, bool logged)
    {
        WebApplicationBuilder builder = WebApplication.CreateBuilder(
            level is null ? [] : [$"--Logging:LogLevel:{Queries}={level}"]);
        LoggingDefaults.AddTo(builder.Configuration);
        using ServiceProvider services = builder.Services.BuildServiceProvider();

        ILogger logger = services.GetRequiredService<ILoggerFactory>().CreateLogger(Queries);

        Assert.Equal(logged, logger.IsEnabled(LogLevel.Information));
        Assert.True(logger.IsEnabled(LogLevel.Error));
    }
}

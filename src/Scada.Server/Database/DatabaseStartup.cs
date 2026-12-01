using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace Scada.Server.Database;

internal sealed class DatabaseStartup(IServiceScopeFactory scopes) : IHostedService
{
    public async Task StartAsync(CancellationToken cancellationToken)
    {
        await using AsyncServiceScope scope = scopes.CreateAsyncScope();
        ScadaDbContext database = scope.ServiceProvider.GetRequiredService<ScadaDbContext>();
        await database.Database.MigrateAsync(cancellationToken);
    }

    public Task StopAsync(CancellationToken cancellationToken) => Task.CompletedTask;

    public static void MapDatabaseHealth(WebApplication app)
    {
        app.MapGet("/api/health", async (ScadaDbContext database, CancellationToken cancellationToken) =>
        {
            try
            {
                if (await database.Database.CanConnectAsync(cancellationToken)
                    && !(await database.Database.GetPendingMigrationsAsync(cancellationToken)).Any())
                {
                    return Results.Ok(new { database = "ready" });
                }
            }
            catch (NpgsqlException)
            {
                // A database connection can fail after the successful connectivity probe.
            }

            return Results.StatusCode(StatusCodes.Status503ServiceUnavailable);
        });
    }
}

using Npgsql;

namespace Scada.Server.Database;

internal static class DatabaseStartup
{
    public static void AddDatabaseStartup(this IServiceCollection services,
        Func<NpgsqlConnection, NpgsqlTransaction, Task> seed)
    {
        services.AddHostedService(provider =>
            new DatabaseInitializer(provider.GetRequiredService<NpgsqlDataSource>(), seed));
    }

    private sealed class DatabaseInitializer(
        NpgsqlDataSource database, Func<NpgsqlConnection, NpgsqlTransaction, Task> seed) : IHostedService
    {
        public async Task StartAsync(CancellationToken cancellationToken)
        {
            await using NpgsqlConnection connection = await database.OpenConnectionAsync(cancellationToken);
            await using NpgsqlTransaction transaction = await connection.BeginTransactionAsync(cancellationToken);
            System.Reflection.Assembly assembly = typeof(DatabaseStartup).Assembly;
            IOrderedEnumerable<string> migrations = assembly.GetManifestResourceNames()
                .Where(name => name.StartsWith("Scada.Server.Database.", StringComparison.Ordinal)
                    && name.EndsWith(".sql", StringComparison.Ordinal))
                .Order(StringComparer.Ordinal);

            foreach (string name in migrations)
            {
                await using Stream resource = assembly.GetManifestResourceStream(name)
                    ?? throw new InvalidOperationException($"Database migration is missing: {name}");
                using StreamReader migration = new StreamReader(resource);
                await using NpgsqlCommand command = new NpgsqlCommand(
                    await migration.ReadToEndAsync(cancellationToken), connection, transaction);
                await command.ExecuteNonQueryAsync(cancellationToken);
            }

            await seed(connection, transaction);
            await transaction.CommitAsync(cancellationToken);
        }

        public Task StopAsync(CancellationToken cancellationToken) => Task.CompletedTask;
    }

    public static void MapDatabaseHealth(this WebApplication app)
    {
        app.MapGet("/api/health", async (NpgsqlDataSource dataSource, CancellationToken cancellationToken) =>
        {
            try
            {
                await using NpgsqlCommand command = dataSource.CreateCommand("SELECT 1 FROM scada_schema_migrations WHERE version = 2");
                return await command.ExecuteScalarAsync(cancellationToken) is int
                    ? Results.Ok(new { database = "ready" })
                    : Results.StatusCode(StatusCodes.Status503ServiceUnavailable);
            }
            catch (NpgsqlException)
            {
                return Results.StatusCode(StatusCodes.Status503ServiceUnavailable);
            }
        });
    }
}

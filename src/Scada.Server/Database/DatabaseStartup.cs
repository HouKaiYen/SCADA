using Npgsql;

namespace Scada.Server.Database;

internal static class DatabaseStartup
{
    public static async Task InitializeDatabaseAsync(this WebApplication app,
        Func<NpgsqlConnection, NpgsqlTransaction, Task> seed)
    {
        var database = app.Services.GetRequiredService<NpgsqlDataSource>();
        await using (var connection = await database.OpenConnectionAsync())
        await using (var transaction = await connection.BeginTransactionAsync())
        {
            var assembly = typeof(DatabaseStartup).Assembly;
            var migrations = assembly.GetManifestResourceNames()
                .Where(name => name.StartsWith("Scada.Server.Database.", StringComparison.Ordinal)
                    && name.EndsWith(".sql", StringComparison.Ordinal))
                .Order(StringComparer.Ordinal);

            foreach (var name in migrations)
            {
                await using var resource = assembly.GetManifestResourceStream(name)
                    ?? throw new InvalidOperationException($"Database migration is missing: {name}");
                using var migration = new StreamReader(resource);
                await using var command = new NpgsqlCommand(await migration.ReadToEndAsync(), connection, transaction);
                await command.ExecuteNonQueryAsync();
            }

            await seed(connection, transaction);
            await transaction.CommitAsync();
        }
    }

    public static void MapDatabaseHealth(this WebApplication app)
    {
        app.MapGet("/api/health", async (NpgsqlDataSource dataSource, CancellationToken cancellationToken) =>
        {
            try
            {
                await using var command = dataSource.CreateCommand("SELECT 1 FROM scada_schema_migrations WHERE version = 2");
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

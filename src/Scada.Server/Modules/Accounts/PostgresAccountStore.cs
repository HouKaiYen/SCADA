using Npgsql;

namespace Scada.Server.Modules.Accounts;

internal sealed class PostgresAccountStore(NpgsqlDataSource database)
{
    public static async Task SeedAsync(NpgsqlConnection connection, NpgsqlTransaction transaction, string hash)
    {
        await using NpgsqlCommand command = new NpgsqlCommand("""
            WITH initialized AS (
                INSERT INTO scada_schema_migrations (version) VALUES (3)
                ON CONFLICT DO NOTHING RETURNING version
            )
            INSERT INTO scada_accounts (username, password_hash, role, password_change_required)
            SELECT 'admin', @hash, 'administrator', true FROM initialized
            ON CONFLICT DO NOTHING
            """, connection, transaction);
        command.Parameters.AddWithValue("hash", hash);
        await command.ExecuteNonQueryAsync();
    }

    public async Task<Account?> FindAsync(
        string username, CancellationToken cancellationToken)
    {
        await using NpgsqlCommand query = database.CreateCommand("""
            SELECT password_hash, role, password_change_required FROM scada_accounts WHERE username = @name
            """);
        query.Parameters.AddWithValue("name", username);
        await using NpgsqlDataReader row = await query.ExecuteReaderAsync(cancellationToken);
        return await row.ReadAsync(cancellationToken)
            ? new Account(row.GetString(0), row.GetString(1), row.GetBoolean(2))
            : null;
    }

    public async Task<bool> UpdateInitialPasswordAsync(
        string newHash, string oldHash, CancellationToken cancellationToken)
    {
        await using NpgsqlCommand update = database.CreateCommand("""
            UPDATE scada_accounts SET password_hash = @new_hash, password_change_required = false
            WHERE username = 'admin' AND password_change_required AND password_hash = @old_hash
            """);
        update.Parameters.AddWithValue("new_hash", newHash);
        update.Parameters.AddWithValue("old_hash", oldHash);
        return await update.ExecuteNonQueryAsync(cancellationToken) == 1;
    }

    public async Task<bool> InsertAsync(string username, string hash, string role, CancellationToken cancellationToken)
    {
        await using NpgsqlCommand insert = database.CreateCommand("""
            INSERT INTO scada_accounts (username, password_hash, role)
            VALUES (@name, @hash, @role) ON CONFLICT DO NOTHING
            """);
        insert.Parameters.AddWithValue("name", username);
        insert.Parameters.AddWithValue("hash", hash);
        insert.Parameters.AddWithValue("role", role);
        return await insert.ExecuteNonQueryAsync(cancellationToken) == 1;
    }

    internal sealed record Account(string Hash, string Role, bool MustChange);
}

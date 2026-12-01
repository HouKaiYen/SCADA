using Npgsql;

namespace Scada.Server.Modules.Accounts;

internal static class AccountBootstrap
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
}

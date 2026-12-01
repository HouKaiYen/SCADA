using Npgsql;

namespace Scada.Server.Modules.Licensing;

internal sealed class PostgresLicenseStore(NpgsqlDataSource database)
{
    public async Task SaveAsync(OfflineLicense.Document document, CancellationToken cancellationToken)
    {
        await using NpgsqlCommand command = database.CreateCommand("""
            INSERT INTO scada_offline_license (payload, signature)
            VALUES (@payload, @signature)
            ON CONFLICT (singleton) DO UPDATE SET payload = EXCLUDED.payload, signature = EXCLUDED.signature
            """);
        command.Parameters.AddWithValue("payload", document.Payload!);
        command.Parameters.AddWithValue("signature", document.Signature!);
        await command.ExecuteNonQueryAsync(cancellationToken);
    }

    private const string ReadSql = "SELECT payload, signature FROM scada_offline_license";

    public async Task<OfflineLicense.Document?> ReadAsync(CancellationToken cancellationToken)
    {
        await using NpgsqlCommand command = database.CreateCommand(ReadSql);
        return await ReadAsync(command, cancellationToken);
    }

    public static async Task<OfflineLicense.Document?> ReadForActivationAsync(
        NpgsqlConnection connection, NpgsqlTransaction transaction, CancellationToken cancellationToken)
    {
        await using NpgsqlCommand command = new NpgsqlCommand(
            "LOCK TABLE scada_offline_license IN SHARE MODE; " + ReadSql, connection, transaction);
        return await ReadAsync(command, cancellationToken);
    }

    private static async Task<OfflineLicense.Document?> ReadAsync(
        NpgsqlCommand command, CancellationToken cancellationToken)
    {
        await using NpgsqlDataReader row = await command.ExecuteReaderAsync(cancellationToken);
        return await row.ReadAsync(cancellationToken) ? new(row.GetString(0), row.GetString(1)) : null;
    }
}

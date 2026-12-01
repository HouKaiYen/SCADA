using Npgsql;
using Scada.Server.Modules.Licensing;

namespace Scada.Server.Modules.Points;

internal sealed class PointActivation(NpgsqlDataSource database, OfflineLicense licensing)
{
    internal enum Outcome { Applied, UnknownPoint, CapacityExceeded }

    public async Task<Outcome> ApplyAsync(Guid[] pointIds, bool enabled, CancellationToken cancellationToken)
    {
        await using NpgsqlConnection connection = await database.OpenConnectionAsync(cancellationToken);
        await using NpgsqlTransaction transaction = await connection.BeginTransactionAsync(cancellationToken);
        int limit = enabled ? await licensing.ReadPointLimitAsync(connection, transaction, cancellationToken) : 0;

        // Serialize changes to enabled points until the quota check and write are both committed.
        await using (NpgsqlCommand lockPoints = new NpgsqlCommand(
            "LOCK TABLE scada_points IN SHARE ROW EXCLUSIVE MODE", connection, transaction))
        {
            await lockPoints.ExecuteNonQueryAsync(cancellationToken);
        }

        long current;
        long added;
        await using (NpgsqlCommand read = new NpgsqlCommand("""
            SELECT count(*) FILTER (WHERE id = ANY(@ids)),
                   count(*) FILTER (WHERE enabled AND NOT is_calculated),
                   count(*) FILTER (WHERE id = ANY(@ids) AND NOT enabled AND NOT is_calculated)
            FROM scada_points
            """, connection, transaction))
        {
            read.Parameters.AddWithValue("ids", pointIds);
            await using NpgsqlDataReader rows = await read.ExecuteReaderAsync(cancellationToken);
            await rows.ReadAsync(cancellationToken);
            if (rows.GetInt64(0) != pointIds.Length)
            {
                return Outcome.UnknownPoint;
            }
            current = rows.GetInt64(1);
            added = rows.GetInt64(2);
        }

        if (enabled && added > 0 && current + added > limit)
        {
            return Outcome.CapacityExceeded;
        }

        await using NpgsqlCommand update = new NpgsqlCommand(
            "UPDATE scada_points SET enabled = @enabled WHERE id = ANY(@ids)",
            connection, transaction);
        update.Parameters.AddWithValue("enabled", enabled);
        update.Parameters.AddWithValue("ids", pointIds);
        await update.ExecuteNonQueryAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return Outcome.Applied;
    }
}

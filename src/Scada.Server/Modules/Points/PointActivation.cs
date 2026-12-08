using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Scada.Server.Database;
using Scada.Server.Modules.Licensing;

namespace Scada.Server.Modules.Points;

internal sealed class PointActivation(
    ScadaDbContext database, PostgresLicenseStore licenseStore, OfflineLicense licensing)
{
    internal enum Outcome { Applied, UnknownPoint, CapacityExceeded }

    public async Task<Outcome> ApplyAsync(Guid[] pointIds, bool enabled, CancellationToken cancellationToken)
    {
        await using IDbContextTransaction transaction = await database.Database.BeginTransactionAsync(cancellationToken);
        int limit = enabled ? await ReadPointLimitAsync(cancellationToken) : 0;

        // Keep this lock until the quota check and batch write are both committed.
        await database.Database.ExecuteSqlRawAsync("LOCK TABLE scada_points IN SHARE ROW EXCLUSIVE MODE", cancellationToken);
        DbSet<EquipmentData.Point> points = database.Set<EquipmentData.Point>();
        IQueryable<EquipmentData.Point> selected = points.Where(point => pointIds.Contains(point.Id));

        if (await selected.CountAsync(cancellationToken) != pointIds.Length)
        {
            return Outcome.UnknownPoint;
        }

        if (enabled)
        {
            long added = await selected.LongCountAsync(point => !point.Enabled && !point.IsCalculated, cancellationToken);
            if (added > 0)
            {
                long current = await points.LongCountAsync(point => point.Enabled && !point.IsCalculated, cancellationToken);
                if (current + added > limit)
                {
                    return Outcome.CapacityExceeded;
                }
            }
        }

        await selected.ExecuteUpdateAsync(update => update.SetProperty(point => point.Enabled, enabled), cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return Outcome.Applied;
    }

    private async Task<int> ReadPointLimitAsync(CancellationToken cancellationToken)
    {
        OfflineLicense.Document? document = await licenseStore.ReadForActivationAsync(cancellationToken);
        return document is null ? 0 : licensing.Verify(document)?.PointLimit ?? 0;
    }
}

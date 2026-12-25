using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Scada.Server.Database;
using Scada.Server.Modules.Licensing;

namespace Scada.Server.Modules.Points;

internal sealed class PointActivation(ScadaDbContext database, PointQuota quota)
{
    public async Task<OperationResult> ApplyAsync(Guid[] pointIds, bool enabled, CancellationToken cancellationToken)
    {
        await using IDbContextTransaction transaction = await database.Database.BeginTransactionAsync(cancellationToken);
        int before = await quota.BeginAsync(cancellationToken);
        IQueryable<Point> selected = database.Set<Point>().Where(point => pointIds.Contains(point.Id));
        if (await selected.CountAsync(cancellationToken) != pointIds.Length)
        {
            return OperationResult.Missing;
        }

        await selected.ExecuteUpdateAsync(update => update.SetProperty(point => point.Enabled, enabled), cancellationToken);
        if (await quota.CheckAsync(before, cancellationToken) is { } problem)
        {
            return OperationResult.ConflictBecause("pointQuota", problem);
        }

        await transaction.CommitAsync(cancellationToken);
        return OperationResult.Applied;
    }
}

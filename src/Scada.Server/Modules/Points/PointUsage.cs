using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Licensing;

namespace Scada.Server.Modules.Points;

internal sealed class PointUsage(ScadaDbContext database) : IPointUsage
{
    public Task<int> CountBillableAsync(CancellationToken token) =>
        database.Set<Point>().CountAsync(point => point.Enabled && !point.IsCalculated, token);
}

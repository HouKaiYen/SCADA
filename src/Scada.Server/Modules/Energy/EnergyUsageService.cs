using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Acquisition;
using Scada.Server.Modules.Points;

namespace Scada.Server.Modules.Energy;

internal sealed class EnergyUsageService(ScadaDbContext database)
{
    private const int MaximumSamples = 10000;

    public async Task<OperationResult> ReadAsync(Guid pointId, DateTimeOffset from, DateTimeOffset to, CancellationToken token)
    {
        if (from >= to)
        {
            return OperationResult.Invalid;
        }

        string? unit = await (from point in database.Set<Point>().AsNoTracking()
                              join device in database.Set<Device>() on point.DeviceId equals device.Id
                              where point.Id == pointId && (device.CategoryCode == "power" || device.CategoryCode == "water")
                              select device.CategoryCode == "power" ? "kWh" : "m³").SingleOrDefaultAsync(token);
        if (unit is null)
        {
            return OperationResult.Missing;
        }

        DateTime start = from.UtcDateTime;
        DateTime end = to.UtcDateTime;
        List<PointSample> samples = await database.Set<PointSample>().AsNoTracking()
            .Where(sample => sample.PointId == pointId && sample.SampledAt >= start && sample.SampledAt <= end)
            .OrderBy(sample => sample.SampledAt).Take(MaximumSamples + 1).ToListAsync(token);
        if (samples.Count > MaximumSamples)
        {
            return OperationResult.Invalid;
        }

        EnergyUsageTrend trend = EnergyUsageTrend.Calculate(samples);
        if (trend.Total is double total && !double.IsFinite(total))
        {
            return OperationResult.Invalid;
        }

        return OperationResult.Completed(new
        {
            pointId,
            unit,
            from = start,
            to = end,
            observedFrom = samples.FirstOrDefault()?.SampledAt,
            observedTo = samples.LastOrDefault()?.SampledAt,
            trend.Total,
            trend.Intervals
        });
    }
}

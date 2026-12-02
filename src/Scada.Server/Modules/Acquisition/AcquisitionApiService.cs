using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;

namespace Scada.Server.Modules.Acquisition;

internal sealed class AcquisitionApiService(ScadaDbContext database, SimulatedPointDriver driver)
{
    internal sealed record SimulatorReading(double? Value);

    public async Task<OperationResult> LatestAsync(Guid pointId, CancellationToken cancellationToken)
    {
        PointSample? sample = await database.Set<PointSample>().AsNoTracking()
            .Where(item => item.PointId == pointId).OrderByDescending(item => item.SampledAt)
            .FirstOrDefaultAsync(cancellationToken);
        return sample is null ? OperationResult.Missing : OperationResult.Completed(ToResponse(sample));
    }

    public async Task<OperationResult> HistoryAsync(Guid pointId, DateTimeOffset? from, DateTimeOffset? to, int? limit, CancellationToken cancellationToken)
    {
        int count = limit ?? 100;
        if (count is < 1 or > 1000 || from > to)
        {
            return OperationResult.Invalid;
        }

        IQueryable<PointSample> query = database.Set<PointSample>().AsNoTracking()
            .Where(item => item.PointId == pointId);
        if (from is DateTimeOffset start)
        {
            query = query.Where(item => item.SampledAt >= start.UtcDateTime);
        }
        if (to is DateTimeOffset end)
        {
            query = query.Where(item => item.SampledAt <= end.UtcDateTime);
        }
        List<PointSample> samples = await query.OrderByDescending(item => item.SampledAt).Take(count)
            .ToListAsync(cancellationToken);
        samples.Reverse();
        return OperationResult.Completed(samples.Select(ToResponse).ToArray());
    }

    public async Task<OperationResult> SetSimulatorReading(string address, SimulatorReading reading, CancellationToken cancellationToken)
    {
        if (address.Length > 128 || string.IsNullOrWhiteSpace(address)
            || (reading.Value is double value && !double.IsFinite(value)))
        {
            return OperationResult.Invalid;
        }

        bool configured = await (
            from binding in database.Set<EquipmentData.PointBinding>()
            join point in database.Set<EquipmentData.Point>() on binding.PointId equals point.Id
            join device in database.Set<EquipmentData.Device>() on point.DeviceId equals device.Id
            where binding.Address == address && device.Protocol == "simulation"
            select binding.PointId).AnyAsync(cancellationToken);
        if (!configured)
        {
            return OperationResult.Missing;
        }

        driver.SetReading(address, reading.Value);
        return OperationResult.Applied;
    }
    private static object ToResponse(PointSample sample) => new
    {
        sample.PointId,
        sample.SampledAt,
        sample.Value,
        sample.Quality
    };
}

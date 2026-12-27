using Scada.Server.Modules.Acquisition.Sampling;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Points;

namespace Scada.Server.Modules.Acquisition;

/// <summary>一筆讀值；通訊中斷、無法判定或停用時沒有數值，由 Quality 說明。</summary>
internal sealed record PointHistorySample(Guid PointId, DateTime SampledAt, double? Value, string Quality);

internal sealed class AcquisitionService(ScadaDbContext database, SimulatedPointDriver driver)
{
    internal sealed record SimulatorReading(double? Value);

    public async Task<OperationResult> LatestAsync(Guid pointId, CancellationToken cancellationToken)
    {
        PointSample? sample = await database.Set<PointSample>().AsNoTracking()
            .Where(item => item.PointId == pointId).OrderByDescending(item => item.SampledAt)
            .FirstOrDefaultAsync(cancellationToken);
        return sample is null ? OperationResult.Missing : OperationResult.Completed(ToResponse(sample));
    }

    public async Task<OperationResult> HistoryAsync(Guid pointId, DateTimeOffset? from, DateTimeOffset? to, DateTimeOffset? before,
        int? limit, CancellationToken cancellationToken)
    {
        int count = limit ?? 100;
        if (count is < 1 or > 1000 || from > to || from >= before)
        {
            return OperationResult.Invalid;
        }

        IQueryable<PointSample> query = database.Set<PointSample>().AsNoTracking()
            .Where(item => item.PointId == pointId && !item.CurrentOnly);
        if (from is DateTimeOffset start)
        {
            query = query.Where(item => item.SampledAt >= start.UtcDateTime);
        }
        if (to is DateTimeOffset end)
        {
            query = query.Where(item => item.SampledAt <= end.UtcDateTime);
        }
        if (before is DateTimeOffset older)
        {
            query = query.Where(item => item.SampledAt < older.UtcDateTime);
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
            from binding in database.Set<PointBinding>()
            join point in database.Set<Point>() on binding.PointId equals point.Id
            join device in database.Set<Device>() on point.DeviceId equals device.Id
            where binding.Address == address && device.Protocol == "simulation"
            select binding.PointId).AnyAsync(cancellationToken);
        if (!configured)
        {
            return OperationResult.Missing;
        }

        driver.SetReading(address, reading.Value);
        return OperationResult.Applied;
    }

    private static PointHistorySample ToResponse(PointSample sample) =>
        new(sample.PointId, sample.SampledAt, sample.Value, sample.Quality);
}

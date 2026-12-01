using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Acquisition.Bacnet;
using Scada.Server.Modules.Acquisition.Modbus;
using Scada.Server.Modules.Accounts;

namespace Scada.Server.Modules.Acquisition;

internal static class AcquisitionModule
{
    private sealed record SimulatorReading(double? Value);

    public static void AddAcquisition(this IServiceCollection services)
    {
        services.AddSingleton(TimeProvider.System);
        services.AddSingleton<SimulatedPointDriver>();
        services.AddSingleton<ModbusDriver>();
        services.AddSingleton<BacnetDriver>();
        services.AddSingleton<IPointReader>(provider => provider.GetRequiredService<SimulatedPointDriver>());
        services.AddHostedService<PointSampler>();
    }

    public static void MapAcquisition(this WebApplication app)
    {
        RouteGroupBuilder points = app.MapGroup("/api/points/{pointId:guid}").RequireAuthorization();
        points.MapGet("/latest", LatestAsync);
        points.MapGet("/history", HistoryAsync);
        app.MapPut("/api/simulator/{address}", SetSimulatorReading)
            .RequireAuthorization(policy => policy.RequireRole(AccountsModule.Administrator));
    }

    private static async Task<IResult> LatestAsync(Guid pointId, ScadaDbContext database, CancellationToken cancellationToken)
    {
        PointSample? sample = await database.Set<PointSample>().AsNoTracking()
            .Where(item => item.PointId == pointId).OrderByDescending(item => item.SampledAt)
            .FirstOrDefaultAsync(cancellationToken);
        return sample is null ? Results.NotFound() : Results.Ok(sample);
    }

    private static async Task<IResult> HistoryAsync(Guid pointId, DateTimeOffset? from, DateTimeOffset? to, int? limit,
        ScadaDbContext database, CancellationToken cancellationToken)
    {
        int count = limit ?? 100;
        if (count is < 1 or > 1000 || from > to)
        {
            return Results.BadRequest();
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
        return Results.Ok(samples);
    }

    private static async Task<IResult> SetSimulatorReading(string address, SimulatorReading reading,
        SimulatedPointDriver driver, ScadaDbContext database, CancellationToken cancellationToken)
    {
        if (address.Length > 128 || string.IsNullOrWhiteSpace(address)
            || (reading.Value is double value && !double.IsFinite(value)))
        {
            return Results.BadRequest();
        }

        bool configured = await (
            from binding in database.Set<EquipmentData.PointBinding>()
            join point in database.Set<EquipmentData.Point>() on binding.PointId equals point.Id
            join device in database.Set<EquipmentData.Device>() on point.DeviceId equals device.Id
            where binding.Address == address && device.Protocol == "simulation"
            select binding.PointId).AnyAsync(cancellationToken);
        if (!configured)
        {
            return Results.NotFound();
        }

        driver.SetReading(address, reading.Value);
        return Results.NoContent();
    }
}

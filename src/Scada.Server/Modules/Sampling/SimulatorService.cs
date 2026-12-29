using Scada.Server.Modules.Communication;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Points;

namespace Scada.Server.Modules.Sampling;

/// <summary>設定模擬設備位址的讀值。</summary>
internal sealed class SimulatorService(ScadaDbContext database, SimulatedPointDriver driver)
{
    internal sealed record SimulatorReading(double? Value);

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
}

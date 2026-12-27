using System.Collections.Concurrent;

namespace Scada.Server.Modules.Acquisition.Sampling;

internal interface IPointReader
{
    ValueTask<double?> ReadAsync(string address, CancellationToken cancellationToken);
}

internal sealed class SimulatedPointDriver : IPointReader
{
    private readonly ConcurrentDictionary<string, double> readings = new(StringComparer.Ordinal);

    public ValueTask<double?> ReadAsync(string address, CancellationToken cancellationToken)
    {
        cancellationToken.ThrowIfCancellationRequested();
        return ValueTask.FromResult<double?>(readings.TryGetValue(address, out double value) ? value : null);
    }

    public void SetReading(string address, double? value)
    {
        if (value is double reading)
        {
            readings[address] = reading;
        }
        else
        {
            readings.TryRemove(address, out _);
        }
    }
}

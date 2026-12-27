using Scada.Server.Modules.Communication.Modbus;
using Scada.Server.Modules.Communication.Bacnet;
using Scada.Server.Modules.Communication;

namespace Scada.Server.Modules.Sampling.Acquisition;

/// <summary>一個位址的一次讀取；Target 是讀取當時的通訊設定，與目前不同時不採用。</summary>
internal sealed record AddressRead(SamplingPlan.AddressTarget Target, double? Value, CommunicationFailure? Failure, DateTime ReadAt);

/// <summary>依連線讀取設備：組成每條連線持續執行的讀取工作。</summary>
internal sealed partial class ConnectionReader(ModbusDriver modbus, BacnetDriver bacnet, TimeProvider clock, ILogger logger)
{
    /// <summary>最多為等待設備回應準備的執行緒數。</summary>
    private const int MostBlockedThreads = 1000;

    /// <summary>完全讀不到的連線至少隔多久再試。</summary>
    private static readonly TimeSpan SilentRetry = TimeSpan.FromSeconds(1);

    private readonly SilentStations silentStations = new();

    /// <summary>依目前設定組成要持續讀取的工作；停止採集時沒有工作。</summary>
    public Dictionary<Guid, ConnectionLoops<IReadOnlyList<AddressRead>>.Job> JobsFor(SamplingPlan settings, bool stopped)
    {
        Dictionary<Guid, ConnectionLoops<IReadOnlyList<AddressRead>>.Job> jobs = [];
        if (!stopped)
        {
            foreach (IGrouping<Guid, SamplingPlan.ModbusTarget> connection in settings.Modbus.Where(target => target.Enabled)
                .GroupBy(target => target.Connection.Id))
            {
                SamplingPlan.ModbusTarget[] targets = [.. connection];
                jobs[connection.Key] = new(token => ReadModbusAsync(settings, targets, token),
                    reads => PauseAfter(reads, targets[0].Connection.RoundPauseMs));
            }

            AllowBlockedThreads(jobs.Count);
            // 每台 BACnet/IP 設備各自讀取，沒有回應的設備不拖慢其他設備
            foreach (IGrouping<Guid, SamplingPlan.BacnetTarget> device in settings.Bacnet.Where(target => target.Enabled)
                .GroupBy(target => target.Device.DeviceId))
            {
                SamplingPlan.BacnetTarget[] targets = [.. device];
                jobs[device.Key] = new(token => ReadBacnetAsync(settings, targets, token),
                    reads => PauseAfter(reads, targets[0].Device.RoundPauseMs));
            }
        }

        silentStations.Keep(jobs.Keys.ToHashSet());
        return jobs;
    }

    /// <summary>
    /// Modbus 等待回應時會占住執行緒。執行緒集區預設只準備與處理器相同的數量，不足時每秒只增加一兩條，
    /// 連線多時會互相等待，連警報與網頁也變慢；因此依連線數先放寬。
    /// </summary>
    private static void AllowBlockedThreads(int connections)
    {
        ThreadPool.GetMinThreads(out int workers, out int completions);
        ThreadPool.SetMinThreads(Math.Max(workers, Environment.ProcessorCount + Math.Min(connections, MostBlockedThreads)), completions);
    }

    /// <summary>完全讀不到的連線不立即重試，避免離線設備占用線路。</summary>
    private static TimeSpan PauseAfter(IReadOnlyList<AddressRead> reads, int pauseMs)
    {
        TimeSpan pause = TimeSpan.FromMilliseconds(pauseMs);
        return pause < SilentRetry && reads.All(read => read.Failure is not null) ? SilentRetry : pause;
    }

    /// <summary>讀取一條連線的位址，相鄰位址合併讀取。</summary>
    private async Task<IReadOnlyList<AddressRead>> ReadModbusAsync(SamplingPlan settings, SamplingPlan.ModbusTarget[] targets,
        CancellationToken cancellationToken)
    {
        IReadOnlyList<ModbusBatchReader.Result> results = await ModbusBatchReader.ReadAsync(modbus, targets[0].Connection,
            [.. targets.Select(target => new ModbusBatchReader.Request(target.Point.PointId, target.Device, target.Point))],
            silentStations, clock, (error, pointId) => LogModbusReadFailed(logger, error, pointId), cancellationToken);
        return [.. results.Select(result => new AddressRead(settings.Addresses[result.PointId], result.Value,
            result.Failure, result.ReadAt))];
    }

    /// <summary>讀取一台 BACnet/IP 設備的物件，多個物件合併讀取。</summary>
    private async Task<IReadOnlyList<AddressRead>> ReadBacnetAsync(SamplingPlan settings, SamplingPlan.BacnetTarget[] targets,
        CancellationToken cancellationToken)
    {
        IReadOnlyList<BacnetRead> reads = await bacnet.TryReadAsync(targets[0].Device,
            [.. targets.Select(target => target.Point)], cancellationToken);
        DateTime readAt = clock.GetUtcNow().UtcDateTime;
        List<AddressRead> results = new(targets.Length);
        foreach ((SamplingPlan.BacnetTarget target, BacnetRead read) in targets.Zip(reads))
        {
            if (read.Error is { } error)
            {
                LogBacnetReadFailed(logger, error, target.Point.PointId);
            }

            results.Add(new AddressRead(settings.Addresses[target.Point.PointId], read.Value, read.Failure, readAt));
        }

        return results;
    }

    [LoggerMessage(Level = LogLevel.Debug, Message = "Unable to read Modbus point {PointId}.")]
    private static partial void LogModbusReadFailed(ILogger logger, Exception error, Guid pointId);

    [LoggerMessage(Level = LogLevel.Debug, Message = "Unable to read BACnet point {PointId}.")]
    private static partial void LogBacnetReadFailed(ILogger logger, Exception error, Guid pointId);
}

using System.Net.Sockets;
using NModbus;

namespace Scada.Server.Modules.Acquisition.Modbus;

/// <summary>
/// 採集一條連線的位址：同一模組、同一區段的相鄰位址依模組區塊大小合併讀取，整輪共用一條連線。
/// </summary>
internal static class ModbusBatchReader
{
    internal sealed record Request(Guid PointId, ModbusDevice Device, ModbusPoint Point);

    /// <summary>一個位址的讀取結果；失敗時 Value 為空值並帶原因。</summary>
    internal sealed record Result(Guid PointId, double? Value, ModbusFailure? Failure, DateTime ReadAt);

    /// <summary>依序讀取各段；連續連不上超過重試次數時，其餘位址直接視為同樣的失敗。</summary>
    public static async Task<IReadOnlyList<Result>> ReadAsync(ModbusDriver driver, ModbusConnection connection,
        IReadOnlyList<Request> requests, TimeProvider clock, Action<Exception, Guid> failed,
        CancellationToken cancellationToken)
    {
        await using IAsyncDisposable hold = driver.Hold(connection.Id);
        List<Result> results = new(requests.Count);
        int refused = 0;
        ModbusFailure? unreachable = null;
        foreach (IGrouping<(ModbusDevice Device, string Area), Request> group in requests.GroupBy(request => (request.Device, request.Point.Area)))
        {
            ILookup<int, Guid> points = group.ToLookup(request => request.Point.Address, request => request.PointId);
            foreach ((int start, int count) in ReadingBlocks.Plan(points.Select(item => item.Key),
                group.Key.Device.BlockSize(group.Key.Area)))
            {
                await ReadBlockAsync(group.Key.Device, group.Key.Area, start, count, points);
            }
        }
        return results;

        async Task ReadBlockAsync(ModbusDevice device, string area, int start, int count, ILookup<int, Guid> points)
        {
            int[]? values = null;
            ModbusFailure? failure = unreachable;
            if (failure is null)
            {
                try
                {
                    values = await driver.ReadBlockAsync(connection, device, area, start, count, cancellationToken);
                    refused = 0;
                    if (values.Length < count)
                    {
                        throw new IOException("The Modbus response is shorter than requested.");
                    }
                }
                catch (Exception error) when (error is IOException or SocketException or TimeoutException
                    or UnauthorizedAccessException or SlaveException)
                {
                    values = null;
                    // 整段回例外碼（例如其中一個位址不存在）：逐一讀取，只讓失敗的位址變壞
                    if (error is SlaveException && count > 1)
                    {
                        refused = 0;
                        for (int address = start; address < start + count; address++)
                        {
                            await ReadBlockAsync(device, area, address, 1, points);
                        }
                        return;
                    }

                    failure = ModbusFailure.Classify(error);
                    foreach (Guid pointId in Enumerable.Range(start, count).SelectMany(address => points[address]))
                    {
                        failed(error, pointId);
                    }
                    refused = error is ModbusConnectTimeoutException or SocketException ? refused + 1 : 0;
                    if (refused > connection.Retries)
                    {
                        unreachable = failure;
                    }
                }
            }

            DateTime readAt = clock.GetUtcNow().UtcDateTime;
            for (int index = 0; index < count; index++)
            {
                double? value = values is null ? null : values[index];
                results.AddRange(points[start + index].Select(pointId => new Result(pointId, value, failure, readAt)));
            }
        }
    }
}

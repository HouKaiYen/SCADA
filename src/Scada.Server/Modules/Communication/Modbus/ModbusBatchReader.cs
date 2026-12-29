using System.Net.Sockets;
using NModbus;

namespace Scada.Server.Modules.Communication.Modbus;

/// <summary>
/// 採集一條連線的位址：同一模組、同一區段的相鄰位址依模組區塊大小合併讀取，整輪共用一條連線。
/// 沒有回應的設備只問一段就略過其餘位址，並隔一段時間再試，不拖慢同線的其他設備。
/// </summary>
internal static class ModbusBatchReader
{
    internal sealed record Request(Guid PointId, ModbusDevice Device, ModbusPoint Point);

    /// <summary>一個位址的讀取結果；失敗時 Value 為空值並帶原因。</summary>
    internal sealed record Result(Guid PointId, double? Value, CommunicationFailure? Failure, DateTime ReadAt);

    /// <summary>自起始位址連續讀取一段原始值。</summary>
    internal delegate Task<int[]> Ask(ModbusDevice device, string area, int start, int count);

    public static async Task<IReadOnlyList<Result>> ReadAsync(ModbusDriver driver, ModbusConnection connection,
        IReadOnlyList<Request> requests, SilentStations stations, TimeProvider clock, Action<Exception, Guid> failed,
        CancellationToken cancellationToken)
    {
        await using IAsyncDisposable hold = driver.Hold(connection.Id);
        return await ReadAsync((device, area, start, count) =>
            driver.ReadBlockAsync(connection, device, area, start, count, cancellationToken), connection, requests, stations, clock, failed);
    }

    /// <summary>依序讀取各設備；連續連不上超過重試次數時，其餘位址直接視為同樣的失敗。</summary>
    internal static async Task<IReadOnlyList<Result>> ReadAsync(Ask ask, ModbusConnection connection, IReadOnlyList<Request> requests,
        SilentStations stations, TimeProvider clock, Action<Exception, Guid> failed)
    {
        SilentStations.Line line = stations.For(connection);
        Round round = new(ask, connection.Retries, clock, failed);
        List<Result> results = new(requests.Count);
        List<SilentStations.Station> asked = [];
        foreach (IGrouping<ModbusDevice, Request> device in requests.GroupBy(request => request.Device))
        {
            SilentStations.Station station = line.For(device.Key);
            asked.Add(station);
            Block[] blocks = [.. device.GroupBy(request => request.Point.Area).SelectMany(area =>
            {
                ILookup<int, Guid> points = area.ToLookup(request => request.Point.Address, request => request.PointId);
                return ReadingBlocks.Plan(points.Select(item => item.Key), device.Key.BlockSize(area.Key))
                    .Select(block => new Block(area.Key, block.Start, block.Count, points));
            })];
            await round.ReadAsync(station, blocks);
            results.AddRange(blocks.SelectMany(block => block.Results));
        }

        line.Finish(asked, clock.GetUtcNow().UtcDateTime);
        return results;
    }

    /// <summary>一次詢問的一段位址與它的結果。</summary>
    private sealed record Block(string Area, int Start, int Count, ILookup<int, Guid> Points)
    {
        public List<Result> Results { get; } = [];

        public (string Area, int Start) Key => (Area, Start);

        public void Add(int start, int[]? values, int count, CommunicationFailure? failure, DateTime at)
        {
            for (int index = 0; index < count; index++)
            {
                double? value = values is null ? null : values[index];
                Results.AddRange(Points[start + index].Select(pointId => new Result(pointId, value, failure, at)));
            }
        }

        public void Fail(CommunicationFailure failure, DateTime at) => Add(Start, null, Count, failure, at);
    }

    /// <summary>一條連線的一輪讀取。</summary>
    private sealed class Round(Ask ask, int retries, TimeProvider clock, Action<Exception, Guid> failed)
    {
        private int refused;
        private CommunicationFailure? unreachable;

        private DateTime Now => clock.GetUtcNow().UtcDateTime;

        /// <summary>
        /// 讀取一台設備的各段。沒有回應時改問曾經回應過的另一段，仍沒有回應就不再等待其餘各段；
        /// 只有部分位址不回應的設備，其他各段照常讀取。
        /// </summary>
        public async Task ReadAsync(SilentStations.Station station, Block[] blocks)
        {
            station.Begin();
            if (station.IsSkipped(Now))
            {
                Skip(blocks, station.Failure!.Value);
                return;
            }

            List<Block> left = [.. blocks];
            bool retrying = station.Failure is not null;
            bool confirming = false;
            int next = retrying ? station.Probe(Keys(left)) : 0;
            CommunicationFailure? silence = null;
            while (left.Count > 0)
            {
                Block block = left[next];
                left.RemoveAt(next);
                next = 0;
                if (await ReadAsync(station, block) is not { } failure)
                {
                    continue;
                }

                silence = failure;
                if (station.Answered)
                {
                    continue;
                }

                if (retrying || confirming)
                {
                    break;
                }

                int known = station.Known(Keys(left));
                confirming = known >= 0;
                next = Math.Max(known, 0);
            }

            if (silence is not null && !station.Answered)
            {
                station.Lose(silence, Now);
                Skip(left, (silence, Now));
            }
        }

        private static (string, int)[] Keys(IEnumerable<Block> blocks) => [.. blocks.Select(block => block.Key)];

        private static void Skip(IEnumerable<Block> blocks, (CommunicationFailure Reason, DateTime At) failure)
        {
            foreach (Block block in blocks)
            {
                block.Fail(failure.Reason, failure.At);
            }
        }

        /// <summary>讀取一段；設備沒有回應時回傳原因。其他失敗（連不上、連線中斷）只記在結果內。</summary>
        private async Task<CommunicationFailure?> ReadAsync(SilentStations.Station station, Block block)
        {
            (CommunicationFailure? failure, bool replied) = await ReadAsync(station.Device, block, block.Start, block.Count);
            if (replied)
            {
                station.Reply(block.Key);
                return null;
            }

            if (failure is not { NoResponse: true })
            {
                return null;
            }

            station.Silence(block.Key);
            return failure;
        }

        private async Task<(CommunicationFailure? Failure, bool Replied)> ReadAsync(ModbusDevice device, Block block, int start, int count)
        {
            if (unreachable is not null)
            {
                block.Add(start, null, count, unreachable, Now);
                return (unreachable, false);
            }

            try
            {
                int[] values = await ask(device, block.Area, start, count);
                refused = 0;
                if (values.Length < count)
                {
                    throw new IOException("The Modbus response is shorter than requested.");
                }

                block.Add(start, values, count, null, Now);
                return (null, true);
            }
            catch (Exception error) when (error is IOException or SocketException or TimeoutException
                or UnauthorizedAccessException or SlaveException)
            {
                CommunicationFailure failure = CommunicationFailure.Classify(error);
                bool replied = error is SlaveException && !failure.NoResponse;
                // 整段回例外碼（例如其中一個位址不存在）：逐一讀取，只讓失敗的位址變壞
                if (replied && count > 1)
                {
                    refused = 0;
                    for (int address = start; address < start + count; address++)
                    {
                        await ReadAsync(device, block, address, 1);
                    }

                    return (null, true);
                }

                foreach (Guid pointId in Enumerable.Range(start, count).SelectMany(address => block.Points[address]))
                {
                    failed(error, pointId);
                }

                refused = error is ModbusConnectTimeoutException or SocketException ? refused + 1 : 0;
                if (refused > retries)
                {
                    unreachable = failure;
                }

                block.Add(start, null, count, failure, Now);
                return (failure, replied);
            }
        }
    }
}

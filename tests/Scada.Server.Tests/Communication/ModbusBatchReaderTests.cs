using Scada.Server.Modules.Communication.Modbus;
using Scada.Server.Modules.Communication;
using System.Buffers.Binary;
using System.Diagnostics;
using System.Net;
using System.Net.Sockets;

namespace Scada.Server.Tests.Communication;

public class ModbusBatchReaderTests
{
    [Fact]
    public void PlanMergesNeighboursAndStopsAtGapsAndBlockSize()
    {
        Assert.Equal([(0, 30), (100, 30)],
            ReadingBlocks.Plan(Enumerable.Range(0, 30).Concat(Enumerable.Range(100, 30)), 64));
        Assert.Equal([(0, 32), (32, 18)], ReadingBlocks.Plan(Enumerable.Range(0, 50), 32));
        Assert.Equal([(3, 1), (4, 1)], ReadingBlocks.Plan([4, 3], 1));
    }

    [Fact]
    public void UnsetBlockSizesUseDefaults()
    {
        ModbusDevice plain = new(Guid.NewGuid(), Guid.NewGuid(), "tcp", 1);
        Assert.Equal(64, plain.BlockSize("holdingRegister"));
        Assert.Equal(64, plain.BlockSize("inputRegister"));
        Assert.Equal(512, plain.BlockSize("coil"));
        Assert.Equal(512, plain.BlockSize("discreteInput"));
        ModbusDevice tuned = plain with { RegisterBlock = 8, CoilBlock = 16 };
        Assert.Equal(8, tuned.BlockSize("inputRegister"));
        Assert.Equal(16, tuned.BlockSize("coil"));
    }

    [Fact]
    public async Task AdjacentAddressesAreReadInBlocksOverOneConnectionPerRound()
    {
        await using FakeGateway gateway = new();
        using ModbusDriver driver = new();
        ModbusConnection connection = gateway.Connection();
        int[] addresses = [.. Enumerable.Range(0, 30), .. Enumerable.Range(100, 30)];
        ModbusBatchReader.Request[] requests = [.. Requests(connection, 1, addresses), .. Requests(connection, 10, 5)];

        IReadOnlyList<ModbusBatchReader.Result> results = await ReadAsync(driver, connection, requests);

        Assert.Equal([(1, 0, 30), (1, 100, 30), (10, 5, 1)], gateway.Requests);
        Assert.Equal(1, gateway.Connections);
        // 讀值與逐點讀取相同
        foreach (ModbusBatchReader.Request request in requests)
        {
            double value = await driver.ReadAsync(connection, request.Device, request.Point, default);
            Assert.Equal(value, results.Single(result => result.PointId == request.PointId).Value);
        }
    }

    [Fact]
    public async Task MissingAddressFallsBackToSingleReadsAndOnlyItFails()
    {
        await using FakeGateway gateway = new() { Missing = 2 };
        using ModbusDriver driver = new();
        ModbusConnection connection = gateway.Connection();
        ModbusBatchReader.Request[] requests = Requests(connection, 1, 0, 1, 2, 3);

        IReadOnlyList<ModbusBatchReader.Result> results = await ReadAsync(driver, connection, requests);

        Assert.Equal([100, 101, null, 103], results.Select(result => result.Value));
        Assert.Equal(new CommunicationFailure(CommunicationFailure.ModbusException, 2), results[2].Failure);
        Assert.Equal([(1, 0, 4), (1, 0, 1), (1, 1, 1), (1, 2, 1), (1, 3, 1)], gateway.Requests);
        Assert.Equal(1, gateway.Connections);
    }

    [Fact]
    public async Task SilentBlockOnlyMarksItsOwnAddresses()
    {
        await using FakeGateway gateway = new() { Silent = 100 };
        using ModbusDriver driver = new();
        ModbusConnection connection = gateway.Connection(timeout: 300);

        IReadOnlyList<ModbusBatchReader.Result> results = await ReadAsync(driver, connection,
            Requests(connection, 1, 0, 1, 100, 101));

        Assert.Equal([100, 101, null, null], results.Select(result => result.Value));
        Assert.All(results.Skip(2), result => Assert.Equal(CommunicationFailure.Timeout, result.Failure!.Kind));
    }

    [Fact]
    public async Task DroppedConnectionIsReopenedWithoutLosingReadings()
    {
        await using FakeGateway gateway = new() { CloseAfterReply = true };
        using ModbusDriver driver = new();
        ModbusConnection connection = gateway.Connection();

        IReadOnlyList<ModbusBatchReader.Result> results = await ReadAsync(driver, connection,
            Requests(connection, 1, 0, 100, 200));

        Assert.Equal([100, 200, 300], results.Select(result => result.Value));
        Assert.Equal(3, gateway.Connections);
    }

    /// <summary>前一次詢問結束到下一次開始至少間隔設定的時間；只改部分位元的寫入先讀再寫，中間也要間隔。</summary>
    [Fact]
    public async Task ExchangesOnOneConnectionKeepTheConfiguredPause()
    {
        await using FakeGateway gateway = new();
        using ModbusDriver driver = new();
        ModbusConnection connection = gateway.Connection() with { RequestPauseMs = 150 };
        ModbusDevice device = new(Guid.NewGuid(), connection.Id, "tcp", 1);

        await driver.ReadBlockAsync(connection, device, "holdingRegister", 0, 1, default);
        await driver.ReadBlockAsync(connection, device, "holdingRegister", 1, 1, default);
        await driver.WriteAsync(connection, device, new ModbusPoint(Guid.NewGuid(), "holdingRegister", 2), 1, default);
        await driver.WriteMaskedRegisterAsync(connection, device, 3, 1, 1, default);

        Assert.Equal(5, gateway.Received.Count);
        Assert.All(gateway.Received.Zip(gateway.Received.Skip(1)), pair =>
            Assert.InRange(Stopwatch.GetElapsedTime(pair.First, pair.Second).TotalMilliseconds, 145, 5000));
    }

    private static ModbusBatchReader.Request[] Requests(ModbusConnection connection, int unit, params int[] addresses)
    {
        ModbusDevice device = new(Guid.NewGuid(), connection.Id, "tcp", unit);
        return [.. addresses.Select(address =>
        {
            Guid pointId = Guid.NewGuid();
            return new ModbusBatchReader.Request(pointId, device, new ModbusPoint(pointId, "holdingRegister", address));
        })];
    }

    private static Task<IReadOnlyList<ModbusBatchReader.Result>> ReadAsync(ModbusDriver driver,
        ModbusConnection connection, ModbusBatchReader.Request[] requests) =>
        ModbusBatchReader.ReadAsync(driver, connection, requests, new SilentStations(), TimeProvider.System, (_, _) => { }, default);

    /// <summary>只回應讀保持暫存器的閘道，值為位址加 100；記下每個請求與連線數。</summary>
    private sealed class FakeGateway : IAsyncDisposable
    {
        private readonly TcpListener listener = new(IPAddress.Loopback, 0);
        private readonly CancellationTokenSource stopping = new();
        private readonly Task accepting;
        private int connections;

        public FakeGateway()
        {
            listener.Start();
            accepting = AcceptAsync();
        }

        public int? Missing { get; init; }
        public int? Silent { get; init; }
        public bool CloseAfterReply { get; init; }
        public List<(int Unit, int Start, int Count)> Requests { get; } = [];

        /// <summary>收到每個請求的時間。</summary>
        public List<long> Received { get; } = [];
        public int Connections => Volatile.Read(ref connections);

        public ModbusConnection Connection(int timeout = 20_000) => new(Guid.NewGuid(), "tcp", "127.0.0.1",
            ((IPEndPoint)listener.LocalEndpoint).Port, null, null, null, null, null, timeout, 0);

        public async ValueTask DisposeAsync()
        {
            await stopping.CancelAsync();
            await accepting;
            listener.Stop();
            stopping.Dispose();
        }

        private async Task AcceptAsync()
        {
            List<Task> clients = [];
            try
            {
                while (true)
                {
                    TcpClient client = await listener.AcceptTcpClientAsync(stopping.Token);
                    Interlocked.Increment(ref connections);
                    clients.Add(ServeAsync(client));
                }
            }
            catch (OperationCanceledException)
            {
            }
            await Task.WhenAll(clients);
        }

        private async Task ServeAsync(TcpClient client)
        {
            using (client)
            {
                try
                {
                    NetworkStream stream = client.GetStream();
                    byte[] request = new byte[12];
                    while (true)
                    {
                        await stream.ReadExactlyAsync(request, stopping.Token);
                        int start = BinaryPrimitives.ReadUInt16BigEndian(request.AsSpan(8));
                        int count = BinaryPrimitives.ReadUInt16BigEndian(request.AsSpan(10));
                        lock (Requests)
                        {
                            Received.Add(Stopwatch.GetTimestamp());
                            Requests.Add((request[6], start, count));
                        }
                        if (start == Silent)
                        {
                            continue;
                        }

                        // 單一暫存器寫入的回應與請求相同
                        if (request[7] == 6)
                        {
                            await stream.WriteAsync(request, stopping.Token);
                            continue;
                        }

                        bool missing = Missing >= start && Missing < start + count;
                        byte[] reply = new byte[9 + (missing ? 0 : count * 2)];
                        request.AsSpan(0, 8).CopyTo(reply);
                        BinaryPrimitives.WriteUInt16BigEndian(reply.AsSpan(4), (ushort)(reply.Length - 6));
                        reply[7] = (byte)(missing ? 0x83 : 3);
                        reply[8] = (byte)(missing ? 2 : count * 2);
                        for (int index = 0; !missing && index < count; index++)
                        {
                            BinaryPrimitives.WriteUInt16BigEndian(reply.AsSpan(9 + index * 2), (ushort)(start + index + 100));
                        }
                        await stream.WriteAsync(reply, stopping.Token);
                        if (CloseAfterReply)
                        {
                            return;
                        }
                    }
                }
                catch (Exception error) when (error is IOException or OperationCanceledException)
                {
                }
            }
        }
    }
}

using Scada.Server.Modules.Communication.Modbus;
using System.Net;
using System.Net.Sockets;

namespace Scada.Server.Tests.Communication;

/// <summary>每秒採集一次的設備若每次重新連線，設備多時會用光作業系統的連線編號，連資料庫都連不上。</summary>
public sealed class ModbusConnectionReuseTests
{
    private static readonly ModbusPoint Register = new(Guid.NewGuid(), "holdingRegister", 0);

    [Fact]
    public async Task KeptConnectionIsSharedByLaterReads()
    {
        await using CountingDevice slave = new();
        using ModbusDriver driver = new();
        driver.Keep(new HashSet<Guid> { slave.Connection.Id });

        for (int round = 0; round < 3; round++)
        {
            Assert.Equal(7, await driver.ReadAsync(slave.Connection, slave.Module, Register, default));
        }

        Assert.Equal(1, slave.Accepted);
    }

    [Fact]
    public async Task ConnectionIsClosedOnceItIsNoLongerKept()
    {
        await using CountingDevice slave = new();
        using ModbusDriver driver = new();
        driver.Keep(new HashSet<Guid> { slave.Connection.Id });
        await driver.ReadAsync(slave.Connection, slave.Module, Register, default);
        Assert.Equal(1, slave.Open);

        driver.Keep(new HashSet<Guid>());

        await slave.UntilOpenAsync(0);
    }

    [Fact]
    public async Task KeptConnectionClosedByTheDeviceIsReopenedWithoutLosingTheReading()
    {
        await using CountingDevice slave = new();
        using ModbusDriver driver = new();
        driver.Keep(new HashSet<Guid> { slave.Connection.Id });
        await driver.ReadAsync(slave.Connection, slave.Module, Register, default);

        slave.DropAll();

        Assert.Equal(7, await driver.ReadAsync(slave.Connection, slave.Module, Register, default));
        Assert.Equal(2, slave.Accepted);
    }

    /// <summary>計算連線次數的 Modbus TCP 設備；每個暫存器都回應 7。</summary>
    private sealed class CountingDevice : IAsyncDisposable
    {
        private readonly TcpListener listener = new(IPAddress.Loopback, 0);
        private readonly CancellationTokenSource stop = new();
        private readonly List<TcpClient> clients = [];
        private readonly Task accepting;
        private int accepted;
        private int open;

        public CountingDevice()
        {
            listener.Start();
            Connection = new(Guid.NewGuid(), "tcp", "127.0.0.1", ((IPEndPoint)listener.LocalEndpoint).Port, null, null, null, null, null);
            Module = new(Guid.NewGuid(), Connection.Id, "tcp", 1);
            accepting = AcceptAsync();
        }

        public ModbusConnection Connection { get; }
        public ModbusDevice Module { get; }
        public int Accepted => Volatile.Read(ref accepted);
        public int Open => Volatile.Read(ref open);

        public void DropAll()
        {
            lock (clients)
            {
                clients.ForEach(client => client.Close());
                clients.Clear();
            }
        }

        public async Task UntilOpenAsync(int expected)
        {
            using CancellationTokenSource timeout = new(TimeSpan.FromSeconds(5));
            while (Open != expected)
            {
                await Task.Delay(10, timeout.Token);
            }
        }

        public async ValueTask DisposeAsync()
        {
            await stop.CancelAsync();
            listener.Stop();
            DropAll();
            await accepting;
            stop.Dispose();
        }

        private async Task AcceptAsync()
        {
            try
            {
                while (true)
                {
                    TcpClient client = await listener.AcceptTcpClientAsync(stop.Token);
                    lock (clients)
                    {
                        clients.Add(client);
                    }
                    Interlocked.Increment(ref accepted);
                    Interlocked.Increment(ref open);
                    _ = ServeAsync(client);
                }
            }
            catch (Exception error) when (error is OperationCanceledException or SocketException or ObjectDisposedException)
            {
                // 測試結束
            }
        }

        private async Task ServeAsync(TcpClient client)
        {
            try
            {
                NetworkStream stream = client.GetStream();
                byte[] request = new byte[12];
                while (true)
                {
                    await stream.ReadExactlyAsync(request);
                    await stream.WriteAsync(new byte[] { request[0], request[1], 0, 0, 0, 5, request[6], request[7], 2, 0, 7 });
                }
            }
            catch (Exception error) when (error is IOException or ObjectDisposedException)
            {
                Interlocked.Decrement(ref open);
            }
        }
    }
}

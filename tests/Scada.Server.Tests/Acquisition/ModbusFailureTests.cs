using System.Net;
using System.Net.Sockets;
using Scada.Server.Modules.Acquisition.Modbus;

namespace Scada.Server.Tests.Acquisition;

public sealed class ModbusFailureTests
{
    private static readonly ModbusPoint Register = new(Guid.NewGuid(), "holdingRegister", 0);

    private static async Task<Exception> ReadFailureAsync(int port, int timeoutMs = 300)
    {
        ModbusConnection connection = new(Guid.NewGuid(), "tcp", "127.0.0.1", port, null, null, null, null, null,
            TimeoutMs: timeoutMs, Retries: 0);
        ModbusDevice device = new(Guid.NewGuid(), connection.Id, "tcp", 1);
        using ModbusDriver driver = new();
        return await Assert.ThrowsAnyAsync<Exception>(() => driver.ReadAsync(connection, device, Register, default));
    }

    /// <summary>接受連線並對每個請求照 reply 回應的假設備；reply 為空值時從不回應。</summary>
    private static (TcpListener Listener, Task Server) Serve(Func<byte[], byte[]?> reply)
    {
        TcpListener listener = new(IPAddress.Loopback, 0);
        listener.Start();
        async Task Run()
        {
            List<TcpClient> clients = [];
            try
            {
                while (true)
                {
                    TcpClient client = await listener.AcceptTcpClientAsync();
                    clients.Add(client);
                    byte[] request = new byte[12];
                    int read = await client.GetStream().ReadAsync(request);
                    if (reply(request[..read]) is { } response)
                    {
                        await client.GetStream().WriteAsync(response);
                    }
                }
            }
            catch (Exception error) when (error is ObjectDisposedException or SocketException or IOException or InvalidOperationException)
            {
                // 測試結束，監聽器已關閉。
            }
            finally
            {
                clients.ForEach(client => client.Dispose());
            }
        }

        return (listener, Run());
    }

    [Fact]
    public async Task RefusedConnectionIsAConnectionFailure()
    {
        TcpListener probe = new(IPAddress.Loopback, 0);
        probe.Start();
        int port = ((IPEndPoint)probe.LocalEndpoint).Port;
        probe.Stop();

        ModbusFailure failure = ModbusFailure.Classify(await ReadFailureAsync(port));

        Assert.Equal(ModbusFailure.ConnectionFailed, failure.Kind);
        Assert.Null(failure.ExceptionCode);
    }

    [Fact]
    public async Task ConnectedButSilentSlaveIsATimeout()
    {
        (TcpListener listener, Task server) = Serve(_ => null);
        try
        {
            ModbusFailure failure = ModbusFailure.Classify(await ReadFailureAsync(((IPEndPoint)listener.LocalEndpoint).Port));

            Assert.Equal(ModbusFailure.Timeout, failure.Kind);
        }
        finally
        {
            listener.Stop();
            await server;
        }
    }

    [Theory]
    [InlineData(1)]
    [InlineData(2)]
    [InlineData(3)]
    [InlineData(4)]
    public async Task DeviceExceptionKeepsItsCode(byte code)
    {
        (TcpListener listener, Task server) = Serve(request =>
        {
            byte[] response = new byte[9];
            request[..7].CopyTo(response, 0);
            response[5] = 3;
            response[7] = (byte)(request[7] | 0x80);
            response[8] = code;
            return response;
        });
        try
        {
            ModbusFailure failure = ModbusFailure.Classify(await ReadFailureAsync(((IPEndPoint)listener.LocalEndpoint).Port));

            Assert.Equal(ModbusFailure.ModbusException, failure.Kind);
            Assert.Equal(code, failure.ExceptionCode);
        }
        finally
        {
            listener.Stop();
            await server;
        }
    }

    [Fact]
    public void SerialPortProblemsAreConnectionFailures()
    {
        Assert.Equal(ModbusFailure.ConnectionFailed, ModbusFailure.Classify(new UnauthorizedAccessException()).Kind);
        Assert.Equal(ModbusFailure.ConnectionFailed, ModbusFailure.Classify(new IOException("port closed")).Kind);
    }
}

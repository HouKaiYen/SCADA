using Scada.Server.Modules.Communication.Modbus;
using Scada.Server.Modules.Communication;
using System.Net;
using System.Net.Sockets;

namespace Scada.Server.Tests.Communication;

public sealed class CommunicationFailureTests
{
    private static readonly ModbusPoint Register = new(Guid.NewGuid(), "holdingRegister", 0);

    private static async Task<Exception> ReadFailureAsync(int port, int timeoutMs = 5000)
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

        CommunicationFailure failure = CommunicationFailure.Classify(await ReadFailureAsync(port));

        Assert.Equal(CommunicationFailure.ConnectionFailed, failure.Kind);
        Assert.Null(failure.ExceptionCode);
    }

    [Fact]
    public async Task ConnectedButSilentSlaveIsATimeout()
    {
        (TcpListener listener, Task server) = Serve(_ => null);
        try
        {
            CommunicationFailure failure = CommunicationFailure.Classify(await ReadFailureAsync(((IPEndPoint)listener.LocalEndpoint).Port, 300));

            Assert.Equal(CommunicationFailure.Timeout, failure.Kind);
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
            CommunicationFailure failure = CommunicationFailure.Classify(await ReadFailureAsync(((IPEndPoint)listener.LocalEndpoint).Port));

            Assert.Equal(CommunicationFailure.ModbusException, failure.Kind);
            Assert.Equal(code, failure.ExceptionCode);
        }
        finally
        {
            listener.Stop();
            await server;
        }
    }

    [Fact]
    public async Task LateReplyToATimedOutRequestIsSkipped()
    {
        using TcpListener listener = new(IPAddress.Loopback, 0);
        listener.Start();
        async Task AnswerFirstRequestLate()
        {
            using TcpClient client = await listener.AcceptTcpClientAsync();
            NetworkStream stream = client.GetStream();
            byte[] first = new byte[12];
            byte[] second = new byte[12];
            await stream.ReadExactlyAsync(first);
            // 等到重送的請求才回應，先送出第一個請求的遲來回應
            await stream.ReadExactlyAsync(second);
            await stream.WriteAsync((byte[])[.. first[..5], 5, 1, 3, 2, 0, 11]);
            await stream.WriteAsync((byte[])[.. second[..5], 5, 1, 3, 2, 0, 22]);
        }

        Task server = AnswerFirstRequestLate();
        ModbusConnection connection = new(Guid.NewGuid(), "tcp", "127.0.0.1", ((IPEndPoint)listener.LocalEndpoint).Port,
            null, null, null, null, null, TimeoutMs: 1000, Retries: 2);
        using (ModbusDriver driver = new())
        {
            object value = await driver.ReadAsync(connection, new(Guid.NewGuid(), connection.Id, "tcp", 1), Register, default);
            Assert.Equal("22", Convert.ToString(value, System.Globalization.CultureInfo.InvariantCulture));
        }

        await server;
    }

    [Fact]
    public void SerialPortProblemsAreConnectionFailures()
    {
        Assert.Equal(CommunicationFailure.ConnectionFailed, CommunicationFailure.Classify(new UnauthorizedAccessException()).Kind);
        Assert.Equal(CommunicationFailure.ConnectionFailed, CommunicationFailure.Classify(new IOException("port closed")).Kind);
    }
}

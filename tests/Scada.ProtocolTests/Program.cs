using System.Buffers.Binary;
using System.Net;
using Scada.Server.Deployment;
using Microsoft.AspNetCore.Http;
using System.Net.Sockets;
using NModbus;
using NModbus.IO;
using Scada.Server.Modules.Acquisition.Modbus;

EquipmentCommandPriorityScenarios.Run();
EquipmentScheduleScenarios.Run();
EquipmentInterlockScenarios.Run();
EnergyUsageScenarios.Run();
DemandSheddingScenarios.Run();
PointDecodingScenarios.Run();
if (Environment.GetEnvironmentVariable("SCADA_INTERLOCK_TEST_CONNECTION") is string interlockConnection)
{
    await EquipmentInterlockScenarios.VerifyPostgresAsync(interlockConnection);
}

ModbusConnection connection = new(Guid.NewGuid(), "rtu", null, null, "COM7", 19200, 8, "even", 1);
Dictionary<byte, ushort> registers = new() { [1] = 100, [2] = 200 };
List<byte> requests = [];
ModbusDriver driver = new(config =>
{
    Expect(config == connection, "The serial bus settings were not passed to the transport.");
    return new SimulatedRtu(registers, requests);
});
ModbusPoint point = new(Guid.NewGuid(), "holdingRegister", 0);
ModbusDevice first = new(Guid.NewGuid(), connection.Id, "rtu", 1);
ModbusDevice second = new(Guid.NewGuid(), connection.Id, "rtu", 2);

Expect(await driver.ReadAsync(connection, first, point, default) == 100, "Unit 1 register did not match.");
Expect(await driver.ReadAsync(connection, second, point, default) == 200, "Unit 2 register did not match.");
await driver.WriteAsync(connection, second, point, 250, default);
Expect(await driver.ReadAsync(connection, second, point, default) == 250, "The write did not reach unit 2.");
try
{
    await driver.ReadAsync(connection, second with { UnitId = 3 }, point, default);
    throw new InvalidOperationException("The silent device should time out.");
}
catch (TimeoutException)
{
}
Expect(requests.SequenceEqual(new byte[] { 1, 2, 2, 2, 3 }), "Unexpected RTU request order.");
Console.WriteLine("PASS: point-management / RTU frame checksum, shared bus order, read, write and timeout");

TcpListener listener = new(IPAddress.Loopback, 0);
listener.Start();
using CancellationTokenSource stopListening = new();
ModbusFactory factory = new();
using IModbusSlaveNetwork network = factory.CreateSlaveNetwork(listener);
network.AddSlave(factory.CreateSlave(1));
network.AddSlave(factory.CreateSlave(2));
Task server = network.ListenAsync(stopListening.Token);
try
{
    ModbusConnection tcp = new(Guid.NewGuid(), "tcp", "127.0.0.1",
        ((IPEndPoint)listener.LocalEndpoint).Port, null, null, null, null, null);
    ModbusDevice tcpFirst = first with { ConnectionId = tcp.Id, Transport = "tcp" };
    ModbusDevice tcpSecond = second with { ConnectionId = tcp.Id, Transport = "tcp" };
    await driver.WriteAsync(tcp, tcpFirst, point, 101, default);
    await driver.WriteAsync(tcp, tcpSecond, point, 202, default);
    Expect(await driver.ReadAsync(tcp, tcpFirst, point, default) == 101, "TCP unit 1 register did not match.");
    Expect(await driver.ReadAsync(tcp, tcpSecond, point, default) == 202, "TCP unit 2 register did not match.");
    Console.WriteLine("PASS: point-management / TCP Gateway read and write stay isolated by Unit ID");
}
finally
{
    await stopListening.CancelAsync();
    try
    {
        await server;
    }
    catch (OperationCanceledException) when (stopListening.IsCancellationRequested)
    {
    }
    catch (SocketException error) when (stopListening.IsCancellationRequested
        && error.SocketErrorCode == SocketError.OperationAborted)
    {
    }
    finally
    {
        listener.Stop();
    }
}

BacnetSimulation.Verify();
DeploymentAccess access = new(["192.0.2.0/24", "2001:db8:1::/48"]);
Expect(access.Allows(IPAddress.Parse("192.0.2.21"), "scada.invalid", true, false), "Approved HTTPS subnet was denied.");
Expect(access.Allows(IPAddress.Parse("::ffff:192.0.2.21"), "scada.invalid", true, false), "IPv4-mapped peer was denied.");
Expect(!access.Allows(IPAddress.Parse("192.0.2.21"), "scada.invalid", false, false), "Remote HTTP was allowed.");
Expect(!access.Allows(IPAddress.Parse("198.51.100.21"), "scada.invalid", true, false), "Unapproved subnet was allowed.");
Expect(!access.Allows(IPAddress.Loopback, "localhost", false, true), "Forwarding headers bypassed the local listener policy.");
Expect(access.Allows(IPAddress.IPv6Loopback, "[::1]", false, false), "Local maintenance connection was denied.");
Expect(!access.Allows(IPAddress.Loopback, "scada.invalid", false, false), "A non-local host bypassed the local listener policy.");
string proxyKey = new('x', 48);
LoopbackProxyAccess proxy = new(IPAddress.Parse("203.0.113.5"), proxyKey);
DefaultHttpContext ValidProxyRequest()
{
    DefaultHttpContext context = new();
    context.Connection.RemoteIpAddress = IPAddress.Loopback;
    context.Request.Host = new HostString("203.0.113.5");
    context.Request.Headers[LoopbackProxyAccess.KeyHeader] = proxyKey;
    context.Request.Headers["X-Forwarded-For"] = "192.0.2.21";
    context.Request.Headers["X-Forwarded-Proto"] = "https";
    return context;
}

DefaultHttpContext proxyRequest = ValidProxyRequest();
Expect(proxy.TryApply(proxyRequest, access) && proxyRequest.Request.IsHttps
    && proxyRequest.Connection.RemoteIpAddress!.Equals(IPAddress.Parse("192.0.2.21"))
    && !proxyRequest.Request.Headers.ContainsKey(LoopbackProxyAccess.KeyHeader), "Trusted proxy context was not established.");
DefaultHttpContext forged = ValidProxyRequest();
forged.Connection.RemoteIpAddress = IPAddress.Parse("192.0.2.21");
Expect(!proxy.TryApply(forged, access), "A non-loopback peer was trusted as a proxy.");
DefaultHttpContext wrongKey = ValidProxyRequest();
wrongKey.Request.Headers[LoopbackProxyAccess.KeyHeader] = new string('y', 48);
Expect(!proxy.TryApply(wrongKey, access), "A request with the wrong proxy key was trusted.");
DefaultHttpContext chain = ValidProxyRequest();
chain.Request.Headers["X-Forwarded-For"] = "192.0.2.21,198.51.100.21";
Expect(!proxy.TryApply(chain, access), "A forwarding chain was accepted.");
DefaultHttpContext unapproved = ValidProxyRequest();
unapproved.Request.Headers["X-Forwarded-For"] = "198.51.100.21";
Expect(!proxy.TryApply(unapproved, access), "An unapproved forwarded client was allowed.");
Expect(DeploymentAccess.RequireLocalDatabase("Host=127.0.0.1;Database=scada") == "Host=127.0.0.1;Database=scada", "Local database changed.");
bool rejectedRemoteDatabase = false;
try
{
    DeploymentAccess.RequireLocalDatabase("Host=localhost,192.0.2.1;Database=scada");
}
catch (InvalidOperationException)
{
    rejectedRemoteDatabase = true;
}
Expect(rejectedRemoteDatabase, "A database list containing a remote host was accepted.");
Console.WriteLine("PASS: windows-deployment / HTTPS, approved subnets and local PostgreSQL");
ReliabilityScenarios.Verify();

static void Expect(bool condition, string message)
{
    if (!condition)
    {
        throw new InvalidOperationException(message);
    }
}

internal sealed class SimulatedRtu(Dictionary<byte, ushort> registers, List<byte> requests) : IStreamResource
{
    private byte[] response = [];
    private int position;

    public int InfiniteTimeout => -1;
    public int ReadTimeout { get; set; }
    public int WriteTimeout { get; set; }

    public void DiscardInBuffer()
    {
        response = [];
        position = 0;
    }

    public int Read(byte[] buffer, int offset, int count)
    {
        int length = Math.Min(count, response.Length - position);
        if (length == 0)
        {
            throw new TimeoutException("The simulated unit did not respond.");
        }
        response.AsSpan(position, length).CopyTo(buffer.AsSpan(offset, length));
        position += length;
        return length;
    }

    public void Write(byte[] buffer, int offset, int count)
    {
        ReadOnlySpan<byte> frame = buffer.AsSpan(offset, count);
        if (frame.Length != 8 || Checksum(frame[..^2]) != BinaryPrimitives.ReadUInt16LittleEndian(frame[^2..])
            || BinaryPrimitives.ReadUInt16BigEndian(frame[2..4]) != 0 || ReadTimeout <= 0)
        {
            throw new InvalidOperationException("Invalid Modbus RTU request.");
        }

        byte unit = frame[0];
        requests.Add(unit);
        if (!registers.TryGetValue(unit, out ushort current))
        {
            return;
        }

        switch (frame[1])
        {
            case 3:
                response = [unit, 3, 2, (byte)(current >> 8), (byte)current, 0, 0];
                BinaryPrimitives.WriteUInt16LittleEndian(response.AsSpan(^2), Checksum(response.AsSpan(..^2)));
                break;
            case 6:
                registers[unit] = BinaryPrimitives.ReadUInt16BigEndian(frame[4..6]);
                response = frame.ToArray();
                break;
            default:
                throw new InvalidOperationException("Unexpected Modbus function.");
        }
    }

    public void Dispose() { }

    private static ushort Checksum(ReadOnlySpan<byte> bytes)
    {
        ushort crc = 0xFFFF;
        foreach (byte value in bytes)
        {
            crc ^= value;
            for (int bit = 0; bit < 8; bit++)
            {
                crc = (ushort)((crc >> 1) ^ ((crc & 1) == 0 ? 0 : 0xA001));
            }
        }
        return crc;
    }
}

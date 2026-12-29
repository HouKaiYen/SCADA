using Scada.Server.Modules.Communication.Modbus;
using System.Net;
using System.Net.Sockets;
using NModbus;

namespace Scada.Server.Tests.Communication;

public sealed class ModbusDriverTests
{
    private static readonly ModbusPoint Register = new(Guid.NewGuid(), "holdingRegister", 0);

    [Fact]
    public async Task RtuBusChecksFramesKeepsRequestOrderReadsWritesAndTimesOut()
    {
        ModbusConnection connection = new(Guid.NewGuid(), "rtu", null, null, "COM7", 19200, 8, "even", 1,
            TimeoutMs: 1000, Retries: 0);
        Dictionary<byte, ushort> registers = new() { [1] = 100, [2] = 200 };
        List<byte> requests = [];
        using ModbusDriver driver = new(config =>
        {
            Assert.True(config == connection, "The serial bus settings were not passed to the transport.");
            return new SimulatedRtu(registers, requests);
        });
        ModbusDevice first = new(Guid.NewGuid(), connection.Id, "rtu", 1);
        ModbusDevice second = new(Guid.NewGuid(), connection.Id, "rtu", 2);

        Assert.True(await driver.ReadAsync(connection, first, Register, default) == 100, "Unit 1 register did not match.");
        Assert.True(await driver.ReadAsync(connection, second, Register, default) == 200, "Unit 2 register did not match.");
        await driver.WriteAsync(connection, second, Register, 250, default);
        Assert.True(await driver.ReadAsync(connection, second, Register, default) == 250, "The write did not reach unit 2.");
        await Assert.ThrowsAsync<TimeoutException>(() =>
            driver.ReadAsync(connection, second with { UnitId = 3 }, Register, default));
        Assert.True(requests.SequenceEqual(new byte[] { 1, 2, 2, 2, 3 }), "Unexpected RTU request order.");
    }

    [Fact]
    public async Task TimedOutRequestsAreRetriedAsConfiguredBeforeFailing()
    {
        ModbusConnection connection = new(Guid.NewGuid(), "rtu", null, null, "COM3", 9600, 8, "none", 1,
            TimeoutMs: 100, Retries: 2);
        List<byte> requests = [];
        using ModbusDriver driver = new(_ => new SimulatedRtu([], requests));
        ModbusDevice silent = new(Guid.NewGuid(), connection.Id, "rtu", 3);

        await Assert.ThrowsAsync<TimeoutException>(() => driver.ReadAsync(connection, silent, Register, default));
        Assert.True(requests.SequenceEqual(new byte[] { 3, 3, 3 }), "A silent unit should be asked once plus two retries.");
    }

    [Fact]
    public async Task MultiRegisterAndMaskedWritesReachTheSlaveWithoutTouchingOtherBits()
    {
        TcpListener listener = new(IPAddress.Loopback, 0);
        listener.Start();
        using CancellationTokenSource stopListening = new();
        ModbusFactory factory = new();
        using IModbusSlaveNetwork network = factory.CreateSlaveNetwork(listener);
        IModbusSlave slave = factory.CreateSlave(1);
        network.AddSlave(slave);
        Task server = network.ListenAsync(stopListening.Token);
        try
        {
            using ModbusDriver driver = new();
            ModbusConnection tcp = new(Guid.NewGuid(), "tcp", "127.0.0.1",
                ((IPEndPoint)listener.LocalEndpoint).Port, null, null, null, null, null);
            ModbusDevice device = new(Guid.NewGuid(), tcp.Id, "tcp", 1);

            await driver.WriteRegistersAsync(tcp, device, 10, [0x4194, 0x0000], default);
            Assert.True(slave.DataStore!.HoldingRegisters.ReadPoints(10, 2).SequenceEqual(new ushort[] { 0x4194, 0 }),
                "Both float32 words should be written in one request.");
            await driver.WriteRegistersAsync(tcp, device, 12, [7], default);
            Assert.True(slave.DataStore.HoldingRegisters.ReadPoints(12, 1)[0] == 7, "A single register is written on its own.");

            slave.DataStore.HoldingRegisters.WritePoints(20, [0b1010_0001_0000_1111]);
            await driver.WriteMaskedRegisterAsync(tcp, device, 20, 0x0070, 0x0050, default);
            Assert.True(slave.DataStore.HoldingRegisters.ReadPoints(20, 1)[0] == 0b1010_0001_0101_1111,
                "Only the masked bits change; the other bits keep their value.");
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
    }

    [Fact]
    public async Task ConcurrentBitWritesToOneRegisterAreQueuedAndAllSurvive()
    {
        TcpListener listener = new(IPAddress.Loopback, 0);
        listener.Start();
        using CancellationTokenSource stopListening = new();
        ModbusFactory factory = new();
        using IModbusSlaveNetwork network = factory.CreateSlaveNetwork(listener);
        IModbusSlave slave = factory.CreateSlave(1);
        network.AddSlave(slave);
        Task server = network.ListenAsync(stopListening.Token);
        try
        {
            using ModbusDriver driver = new();
            ModbusConnection tcp = new(Guid.NewGuid(), "tcp", "127.0.0.1",
                ((IPEndPoint)listener.LocalEndpoint).Port, null, null, null, null, null);
            ModbusDevice device = new(Guid.NewGuid(), tcp.Id, "tcp", 1);
            // 每個寫入都是讀出、改一個位元、寫回；沒有排隊時後寫的會蓋掉先寫的位元
            for (int round = 0; round < 10; round++)
            {
                slave.DataStore!.HoldingRegisters.WritePoints(30, [0]);
                await Task.WhenAll(Enumerable.Range(0, 16).Select(bit => Task.Run(() =>
                    driver.WriteMaskedRegisterAsync(tcp, device, 30, (ushort)(1 << bit), (ushort)(1 << bit), default))));
                Assert.Equal(ushort.MaxValue, slave.DataStore.HoldingRegisters.ReadPoints(30, 1)[0]);
            }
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
    }

    [Fact]
    public async Task SilentConnectionDoesNotDelayOtherConnections()
    {
        // 接受連線但永遠不回應，讀取要等到逾時
        TcpListener silent = new(IPAddress.Loopback, 0);
        silent.Start();
        TcpListener listener = new(IPAddress.Loopback, 0);
        listener.Start();
        using CancellationTokenSource stopListening = new();
        ModbusFactory factory = new();
        using IModbusSlaveNetwork network = factory.CreateSlaveNetwork(listener);
        IModbusSlave slave = factory.CreateSlave(1);
        network.AddSlave(slave);
        slave.DataStore!.HoldingRegisters.WritePoints(0, [42]);
        Task server = network.ListenAsync(stopListening.Token);
        ModbusConnection To(TcpListener target, int timeout) => new(Guid.NewGuid(), "tcp", "127.0.0.1",
            ((IPEndPoint)target.LocalEndpoint).Port, null, null, null, null, null, timeout, 0);
        // 逾時留得夠長：電腦忙碌時正常的回應也可能慢；結束時主動斷線，不必等到逾時
        ModbusConnection dead = To(silent, 60_000);
        ModbusConnection healthy = To(listener, 20_000);
        ModbusPoint point = new(Guid.NewGuid(), "holdingRegister", 0);
        ModbusDriver driver = new();
        Task<double> waiting = Task.Run(() => driver.ReadAsync(dead, new(Guid.NewGuid(), dead.Id, "tcp", 1), point, default));
        TcpClient? accepted = null;
        try
        {
            accepted = await silent.AcceptTcpClientAsync();
            Task<double> reading = Task.Run(() =>
                driver.ReadAsync(healthy, new(Guid.NewGuid(), healthy.Id, "tcp", 1), point, default));
            Assert.Same(reading, await Task.WhenAny(reading, waiting));
            Assert.Equal(42, await reading);
        }
        finally
        {
            accepted?.Dispose();
            silent.Stop();
            await Assert.ThrowsAnyAsync<Exception>(() => waiting);
            await stopListening.CancelAsync();
            try
            {
                await server;
            }
            catch (Exception error) when (error is OperationCanceledException or SocketException)
            {
            }
            listener.Stop();
        }
    }

    [Fact]
    public async Task TcpGatewayKeepsUnitsIsolated()
    {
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
            using ModbusDriver driver = new();
            ModbusConnection tcp = new(Guid.NewGuid(), "tcp", "127.0.0.1",
                ((IPEndPoint)listener.LocalEndpoint).Port, null, null, null, null, null);
            ModbusDevice first = new(Guid.NewGuid(), tcp.Id, "tcp", 1);
            ModbusDevice second = new(Guid.NewGuid(), tcp.Id, "tcp", 2);
            await driver.WriteAsync(tcp, first, Register, 101, default);
            await driver.WriteAsync(tcp, second, Register, 202, default);
            Assert.True(await driver.ReadAsync(tcp, first, Register, default) == 101, "TCP unit 1 register did not match.");
            Assert.True(await driver.ReadAsync(tcp, second, Register, default) == 202, "TCP unit 2 register did not match.");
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
    }
}

using System.Collections.Concurrent;
using System.IO.Ports;
using System.Net.Sockets;
using NModbus;
using NModbus.IO;

namespace Scada.Server.Modules.Acquisition.Modbus;

internal sealed class ModbusDriver : IDisposable
{
    private readonly ModbusFactory factory = new();
    private readonly Func<ModbusConnection, IStreamResource> openSerial;

    // 每條連線一把鎖：採集、診斷與控制在同一條連線上排隊，不同連線互不等待。
    private readonly ConcurrentDictionary<Guid, SemaphoreSlim> gates = new();

    public ModbusDriver() : this(OpenSerial) { }

    internal ModbusDriver(Func<ModbusConnection, IStreamResource> openSerial) => this.openSerial = openSerial;

    public void Dispose()
    {
        foreach (SemaphoreSlim gate in gates.Values)
        {
            gate.Dispose();
        }
    }

    public Task<double> ReadAsync(ModbusConnection connection, ModbusDevice device, ModbusPoint point,
        CancellationToken cancellationToken) =>
        ExchangeAsync<double>(connection, master =>
        {
            byte unit = checked((byte)device.UnitId);
            ushort address = checked((ushort)point.Address);
            return point.Area switch
            {
                "coil" => master.ReadCoils(unit, address, 1)[0] ? 1 : 0,
                "discreteInput" => master.ReadInputs(unit, address, 1)[0] ? 1 : 0,
                "inputRegister" => master.ReadInputRegisters(unit, address, 1)[0],
                "holdingRegister" => master.ReadHoldingRegisters(unit, address, 1)[0],
                _ => throw new ArgumentOutOfRangeException(nameof(point))
            };
        }, cancellationToken);

    /// <summary>診斷讀取：自起始位址連續讀取一段原始值（位元為 0／1），與採集共用同一個連線佇列。</summary>
    public Task<int[]> ReadBlockAsync(ModbusConnection connection, ModbusDevice device, string area, int start, int count,
        CancellationToken cancellationToken) =>
        ExchangeAsync<int[]>(connection, master =>
        {
            byte unit = checked((byte)device.UnitId);
            ushort address = checked((ushort)start);
            ushort quantity = checked((ushort)count);
            return area switch
            {
                "coil" => master.ReadCoils(unit, address, quantity).Select(bit => bit ? 1 : 0).ToArray(),
                "discreteInput" => master.ReadInputs(unit, address, quantity).Select(bit => bit ? 1 : 0).ToArray(),
                "inputRegister" => master.ReadInputRegisters(unit, address, quantity).Select(word => (int)word).ToArray(),
                "holdingRegister" => master.ReadHoldingRegisters(unit, address, quantity).Select(word => (int)word).ToArray(),
                _ => throw new ArgumentOutOfRangeException(nameof(area))
            };
        }, cancellationToken);

    public Task WriteAsync(ModbusConnection connection, ModbusDevice device, ModbusPoint point, ushort value,
        CancellationToken cancellationToken) =>
        ExchangeAsync(connection, master =>
        {
            byte unit = checked((byte)device.UnitId);
            ushort address = checked((ushort)point.Address);
            switch (point.Area)
            {
                case "coil" when value <= 1:
                    master.WriteSingleCoil(unit, address, value != 0);
                    break;
                case "holdingRegister":
                    master.WriteSingleRegister(unit, address, value);
                    break;
                default:
                    throw new ArgumentOutOfRangeException(nameof(point), "Point area or write value is unsupported.");
            }
            return true;
        }, cancellationToken);

    /// <summary>自起始位址依序寫入一或多個暫存器（多個時為單一個 Write Multiple Registers 請求）。</summary>
    public Task WriteRegistersAsync(ModbusConnection connection, ModbusDevice device, int startAddress, ushort[] words,
        CancellationToken cancellationToken) =>
        ExchangeAsync(connection, master =>
        {
            byte unit = checked((byte)device.UnitId);
            ushort start = checked((ushort)startAddress);
            if (words.Length == 1)
            {
                master.WriteSingleRegister(unit, start, words[0]);
            }
            else
            {
                master.WriteMultipleRegisters(unit, start, words);
            }

            return true;
        }, cancellationToken);

    /// <summary>只改暫存器中遮罩內的位元：同一次連線內讀取目前值，合併後寫回，其餘位元保留。</summary>
    public Task WriteMaskedRegisterAsync(ModbusConnection connection, ModbusDevice device, int address, ushort mask,
        ushort value, CancellationToken cancellationToken) =>
        ExchangeAsync(connection, master =>
        {
            byte unit = checked((byte)device.UnitId);
            ushort register = checked((ushort)address);
            ushort current = master.ReadHoldingRegisters(unit, register, 1)[0];
            master.WriteSingleRegister(unit, register, (ushort)((current & ~mask) | (value & mask)));
            return true;
        }, cancellationToken);

    private async Task<T> ExchangeAsync<T>(ModbusConnection connection, Func<IModbusMaster, T> exchange,
        CancellationToken cancellationToken)
    {
        SemaphoreSlim gate = gates.GetOrAdd(connection.Id, _ => new SemaphoreSlim(1, 1));
        await gate.WaitAsync(cancellationToken);
        try
        {
            if (connection.Transport == "tcp")
            {
                using TcpClient tcp = new();
                using CancellationTokenSource connectTimeout = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
                TimeSpan timeout = TimeSpan.FromMilliseconds(connection.TimeoutMs);
                connectTimeout.CancelAfter(timeout);
                try
                {
                    await tcp.ConnectAsync(connection.Host!, connection.Port!.Value, connectTimeout.Token);
                }
                catch (OperationCanceledException error) when (!cancellationToken.IsCancellationRequested)
                {
                    throw new ModbusConnectTimeoutException("The Modbus TCP connection timed out.", error);
                }
                using IModbusMaster master = factory.CreateMaster(tcp);
                return Exchange(master, connection, exchange, cancellationToken);
            }

            if (connection.Transport != "rtu")
            {
                throw new ArgumentOutOfRangeException(nameof(connection));
            }

            cancellationToken.ThrowIfCancellationRequested();
            using IStreamResource stream = openSerial(connection);
            using IModbusMaster rtu = factory.CreateRtuMaster(stream);
            return Exchange(rtu, connection, exchange, cancellationToken);
        }
        finally
        {
            gate.Release();
        }
    }

    private static IStreamResource OpenSerial(ModbusConnection connection)
    {
        SerialPort serial = new(connection.SerialPort!, connection.BaudRate!.Value,
            Enum.Parse<Parity>(connection.Parity!, ignoreCase: true), connection.DataBits!.Value,
            (StopBits)connection.StopBits!.Value);
        try
        {
            serial.Open();
            return new SerialResource(serial);
        }
        catch
        {
            serial.Dispose();
            throw;
        }
    }

    private static T Exchange<T>(IModbusMaster master, ModbusConnection connection, Func<IModbusMaster, T> exchange,
        CancellationToken cancellationToken)
    {
        // 逾時與重試依連線設定；重試次數用盡仍未回應才視為通訊中斷。
        master.Transport.ReadTimeout = connection.TimeoutMs;
        master.Transport.WriteTimeout = connection.TimeoutMs;
        master.Transport.Retries = connection.Retries;
        // 逾時重送後，前次請求的遲來回應交易序號較舊；略過並繼續等本次回應，不當成通訊錯誤。
        master.Transport.RetryOnOldResponseThreshold = (uint)connection.Retries + 1;
        cancellationToken.ThrowIfCancellationRequested();
        return exchange(master);
    }

    private sealed class SerialResource(SerialPort serial) : IStreamResource
    {
        public int InfiniteTimeout => SerialPort.InfiniteTimeout;
        public int ReadTimeout { get => serial.ReadTimeout; set => serial.ReadTimeout = value; }
        public int WriteTimeout { get => serial.WriteTimeout; set => serial.WriteTimeout = value; }

        public void DiscardInBuffer() => serial.DiscardInBuffer();
        public int Read(byte[] buffer, int offset, int count) => serial.Read(buffer, offset, count);
        public void Write(byte[] buffer, int offset, int count) => serial.Write(buffer, offset, count);
        public void Dispose() => serial.Dispose();
    }
}

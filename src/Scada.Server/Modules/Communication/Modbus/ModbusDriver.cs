using System.Diagnostics;
using System.Collections.Concurrent;
using System.IO.Ports;
using System.Net.Sockets;
using NModbus;
using NModbus.IO;

namespace Scada.Server.Modules.Communication.Modbus;

internal sealed class ModbusDriver : IDisposable
{
    private readonly ModbusFactory factory = new();
    private readonly Func<ModbusConnection, IStreamResource> openSerial;

    // 每條連線一把鎖：採集、診斷與控制在同一條連線上排隊，不同連線互不等待。
    private readonly ConcurrentDictionary<Guid, Channel> channels = new();
    private volatile IReadOnlySet<Guid> kept = new HashSet<Guid>();

    public ModbusDriver() : this(OpenSerial) { }

    internal ModbusDriver(Func<ModbusConnection, IStreamResource> openSerial) => this.openSerial = openSerial;

    public void Dispose()
    {
        foreach (Channel channel in channels.Values)
        {
            channel.Dispose();
        }
    }

    /// <summary>
    /// 設定持續採集的連線：讀取後保持開啟，供之後各輪沿用；不在其中的連線用完即關閉。
    /// 每秒重新連線時，結束的連線仍會佔用連線編號一段時間，設備多時會全部用光。
    /// </summary>
    public void Keep(IReadOnlySet<Guid> connectionIds)
    {
        kept = connectionIds;
        foreach ((Guid id, Channel channel) in channels)
        {
            // 使用中的連線由使用者結束時關閉
            if (channel.Master is not null && !IsNeeded(id, channel) && channel.Gate.Wait(0))
            {
                Release(id, channel);
            }
        }
    }

    private bool IsNeeded(Guid connectionId, Channel channel) =>
        Volatile.Read(ref channel.Holds) > 0 || kept.Contains(connectionId);

    /// <summary>用完連線：不再需要時關閉，並讓下一個使用。</summary>
    private void Release(Guid connectionId, Channel channel)
    {
        if (!IsNeeded(connectionId, channel))
        {
            channel.Close();
        }

        channel.Gate.Release();
    }

    /// <summary>
    /// 保留這條連線：放開之前，同一連線的讀寫共用同一條 TCP 連線或序列埠；放開時關閉，持續採集的連線除外。
    /// 沒有保留時，每次讀寫各自開啟與關閉。
    /// </summary>
    public IAsyncDisposable Hold(Guid connectionId)
    {
        Channel channel = channels.GetOrAdd(connectionId, _ => new Channel());
        Interlocked.Increment(ref channel.Holds);
        return new Held(this, connectionId, channel);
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
        }, cancellationToken, write: true);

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
        }, cancellationToken, write: true);

    /// <summary>只改暫存器中遮罩內的位元：同一次連線內讀取目前值，合併後寫回，其餘位元保留。</summary>
    public Task WriteMaskedRegisterAsync(ModbusConnection connection, ModbusDevice device, int address, ushort mask,
        ushort value, CancellationToken cancellationToken) =>
        ExchangeAsync(connection, master =>
        {
            byte unit = checked((byte)device.UnitId);
            ushort register = checked((ushort)address);
            ushort current = master.ReadHoldingRegisters(unit, register, 1)[0];
            // 讀與寫之間不能插入其他詢問，只能在此等待
            Thread.Sleep(connection.RequestPauseMs);
            master.WriteSingleRegister(unit, register, (ushort)((current & ~mask) | (value & mask)));
            return true;
        }, cancellationToken, write: true);

    /// <param name="write">寫入一律用新開的連線，且失敗不重送：沿用的連線可能已被設備關閉，重送會寫兩次。</param>
    private async Task<T> ExchangeAsync<T>(ModbusConnection connection, Func<IModbusMaster, T> exchange,
        CancellationToken cancellationToken, bool write = false)
    {
        Channel channel = channels.GetOrAdd(connection.Id, _ => new Channel());
        await channel.Gate.WaitAsync(cancellationToken);
        try
        {
            // 設定改過就不沿用
            if (write || channel.Settings != connection)
            {
                channel.Close();
            }

            while (true)
            {
                bool reused = channel.Master is not null;
                if (!reused)
                {
                    channel.Open(await OpenAsync(connection, cancellationToken), connection);
                }

                await channel.PauseAsync(connection.RequestPauseMs, cancellationToken);
                try
                {
                    return Exchange(channel.Master!, connection, exchange, cancellationToken);
                }
                catch (SlaveException)
                {
                    // 設備有回應例外碼，連線本身正常
                    throw;
                }
                catch (Exception error)
                {
                    // 其他錯誤一律丟棄連線（逾時後遲來的回應不能留給下一次）
                    channel.Close();
                    // 沿用的連線被對方關掉時，換新連線再讀一次；逾時不重讀，避免多等一輪
                    if (!reused || error is not (IOException or SocketException)
                        || CommunicationFailure.Classify(error).Kind == CommunicationFailure.Timeout)
                    {
                        throw;
                    }
                }
                finally
                {
                    channel.Finished();
                }
            }
        }
        finally
        {
            Release(connection.Id, channel);
        }
    }

    private async Task<IModbusMaster> OpenAsync(ModbusConnection connection, CancellationToken cancellationToken)
    {
        if (connection.Transport == "tcp")
        {
            TcpClient tcp = new();
            try
            {
                using CancellationTokenSource connectTimeout = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
                connectTimeout.CancelAfter(TimeSpan.FromMilliseconds(connection.TimeoutMs));
                try
                {
                    await tcp.ConnectAsync(connection.Host!, connection.Port!.Value, connectTimeout.Token);
                }
                catch (OperationCanceledException error) when (!cancellationToken.IsCancellationRequested)
                {
                    throw new ModbusConnectTimeoutException("The Modbus TCP connection timed out.", error);
                }

                return factory.CreateMaster(tcp);
            }
            catch
            {
                tcp.Dispose();
                throw;
            }
        }

        if (connection.Transport != "rtu")
        {
            throw new ArgumentOutOfRangeException(nameof(connection));
        }

        cancellationToken.ThrowIfCancellationRequested();
        return factory.CreateRtuMaster(openSerial(connection));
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

    /// <summary>一條連線的排隊鎖與保留中的通訊物件。</summary>
    private sealed class Channel : IDisposable
    {
        public readonly SemaphoreSlim Gate = new(1, 1);
        public int Holds;
        private long? lastExchange;

        public IModbusMaster? Master { get; private set; }
        public ModbusConnection? Settings { get; private set; }

        public void Open(IModbusMaster master, ModbusConnection settings)
        {
            Master = master;
            Settings = settings;
        }

        /// <summary>與前一次詢問結束至少間隔設定的時間，讓處理較慢的設備與轉換器來得及回應。</summary>
        public async Task PauseAsync(int pauseMs, CancellationToken cancellationToken)
        {
            if (pauseMs > 0 && lastExchange is { } last
                && TimeSpan.FromMilliseconds(pauseMs) - Stopwatch.GetElapsedTime(last) is { Ticks: > 0 } left)
            {
                // 計時器可能略為提早，進位到整毫秒再多等 1 毫秒
                await Task.Delay((int)Math.Ceiling(left.TotalMilliseconds) + 1, cancellationToken);
            }
        }

        public void Finished() => lastExchange = Stopwatch.GetTimestamp();

        public void Close()
        {
            Master?.Dispose();
            Master = null;
            Settings = null;
        }

        public void Dispose()
        {
            Close();
            Gate.Dispose();
        }
    }

    private sealed class Held(ModbusDriver driver, Guid connectionId, Channel channel) : IAsyncDisposable
    {
        public async ValueTask DisposeAsync()
        {
            Interlocked.Decrement(ref channel.Holds);
            await channel.Gate.WaitAsync();
            driver.Release(connectionId, channel);
        }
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

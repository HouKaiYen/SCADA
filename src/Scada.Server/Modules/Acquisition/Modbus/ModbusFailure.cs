using System.Net.Sockets;
using NModbus;

namespace Scada.Server.Modules.Acquisition.Modbus;

/// <summary>連線建立階段逾時：與「已連線但設備沒有回應」的 <see cref="TimeoutException"/> 區分。</summary>
internal sealed class ModbusConnectTimeoutException(string message, Exception inner) : TimeoutException(message, inner);

/// <summary>一次 Modbus 讀取失敗的原因分類。</summary>
internal sealed record ModbusFailure(string Kind, int? ExceptionCode)
{
    /// <summary>無法連到主機與埠號，或無法開啟序列埠。</summary>
    public const string ConnectionFailed = "connectionFailed";

    /// <summary>已連線，但在逾時與重試後設備沒有回應。</summary>
    public const string Timeout = "timeout";

    /// <summary>設備回應 Modbus 例外，帶例外碼。</summary>
    public const string ModbusException = "modbusException";

    public static ModbusFailure Classify(Exception error) => error switch
    {
        SlaveException slave => new ModbusFailure(ModbusException, slave.SlaveExceptionCode),
        ModbusConnectTimeoutException or SocketException or UnauthorizedAccessException => new ModbusFailure(ConnectionFailed, null),
        TimeoutException => new ModbusFailure(Timeout, null),
        IOException { InnerException: SocketException { SocketErrorCode: SocketError.TimedOut } } => new ModbusFailure(Timeout, null),
        _ => new ModbusFailure(ConnectionFailed, null)
    };
}

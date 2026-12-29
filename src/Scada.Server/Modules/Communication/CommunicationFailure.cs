using System.Net.Sockets;
using NModbus;

namespace Scada.Server.Modules.Communication;

/// <summary>連線建立階段逾時：與「已連線但設備沒有回應」的 <see cref="TimeoutException"/> 區分。</summary>
internal sealed class ModbusConnectTimeoutException(string message, Exception inner) : TimeoutException(message, inner);

/// <summary>一次通訊讀取失敗的原因分類（Modbus 模組與 BACnet 設備共用）。</summary>
internal sealed record CommunicationFailure(string Kind, int? ExceptionCode)
{
    /// <summary>無法連到主機與埠號，或無法開啟序列埠。</summary>
    public const string ConnectionFailed = "connectionFailed";

    /// <summary>已連線，但在逾時與重試後設備沒有回應。</summary>
    public const string Timeout = "timeout";

    /// <summary>設備回應 Modbus 例外，帶例外碼。</summary>
    public const string ModbusException = "modbusException";

    /// <summary>BACnet 設備回應錯誤或無法解讀的值。</summary>
    public const string DeviceError = "deviceError";

    /// <summary>設備沒有回應：等待逾時，或閘道回覆目標設備沒有回應（例外碼 10、11）。</summary>
    public bool NoResponse => Kind == Timeout || (Kind == ModbusException && ExceptionCode is 10 or 11);

    public static CommunicationFailure Classify(Exception error) => error switch
    {
        SlaveException slave => new CommunicationFailure(ModbusException, slave.SlaveExceptionCode),
        ModbusConnectTimeoutException or SocketException or UnauthorizedAccessException => new CommunicationFailure(ConnectionFailed, null),
        TimeoutException => new CommunicationFailure(Timeout, null),
        IOException { InnerException: SocketException { SocketErrorCode: SocketError.TimedOut } } => new CommunicationFailure(Timeout, null),
        _ => new CommunicationFailure(ConnectionFailed, null)
    };
}

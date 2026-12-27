using System.Text.Json.Serialization;

namespace Scada.Server.Modules.Communication;

/// <summary>位址原始值讀不到的原因；只有 exception 帶例外碼。</summary>
internal sealed record ReadingFault(string Kind, [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] int? Code = null)
{
    /// <summary>設備回應 Modbus 例外。</summary>
    public const string Exception = "exception";

    /// <summary>已連線，但逾時與重試後設備沒有回應。</summary>
    public const string Timeout = "timeout";

    /// <summary>無法連到主機或序列埠。</summary>
    public const string Offline = "offline";

    /// <summary>BACnet 設備回應錯誤或無法解讀的值，例如物件不存在。</summary>
    public const string DeviceError = "deviceError";

    /// <summary>位址尚未建立（只有指定區段時會出現）。</summary>
    public const string NotCreated = "notCreated";

    /// <summary>連線或模組已停用，不讀取。</summary>
    public const string Disabled = "disabled";

    public static ReadingFault From(CommunicationFailure failure) => failure.Kind switch
    {
        CommunicationFailure.ModbusException => new ReadingFault(Exception, failure.ExceptionCode),
        CommunicationFailure.Timeout => new ReadingFault(Timeout),
        CommunicationFailure.DeviceError => new ReadingFault(DeviceError),
        _ => new ReadingFault(Offline)
    };
}

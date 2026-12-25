using Scada.Server.Modules.Acquisition.Modbus;

namespace Scada.Server.Modules.Acquisition;

/// <summary>一個通訊位址（Modbus 位址或 BACnet 物件）目前讀到的原始值或失敗原因。</summary>
internal sealed record AddressReading(Guid AddressId, double? Value, ReadingFault? Fault);

/// <summary>診斷推送用的模組原始值來源；各通訊協定各自實作。</summary>
internal interface IModuleReadings
{
    /// <summary>讀取模組（或 BACnet 設備）全部位址；不屬於此協定時回傳 null。</summary>
    Task<IReadOnlyList<AddressReading>?> ReadAsync(Guid moduleId, CancellationToken token);
}


namespace Scada.Server.Modules.Communication.Modbus;

/// <summary>Modbus 站號設定；區塊大小為批次讀取每次最多的數量，空值使用預設值；TemplateName 為建立時選用的設備設定檔型號。</summary>
internal sealed record ModbusDevice(Guid DeviceId, Guid ConnectionId, string Transport, int UnitId, bool Enabled = true,
    int? RegisterBlock = null, int? CoilBlock = null, string? TemplateName = null)
{
    public const int DefaultRegisterBlock = 64;
    public const int DefaultCoilBlock = 512;

    /// <summary>Modbus 單次請求可讀的上限。</summary>
    public const int MaxRegisterBlock = 125;
    public const int MaxCoilBlock = 2000;
    public const int TemplateNameLength = 100;

    /// <summary>指定區段每次最多讀取的數量。</summary>
    public int BlockSize(string area) => area is "coil" or "discreteInput"
        ? CoilBlock ?? DefaultCoilBlock
        : RegisterBlock ?? DefaultRegisterBlock;
}

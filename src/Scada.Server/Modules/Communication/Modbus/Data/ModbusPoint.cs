
namespace Scada.Server.Modules.Communication.Modbus;

internal sealed record ModbusPoint(Guid PointId, string Area, int Address)
{
    /// <summary>暫存器位址（數值）；coil 與 discreteInput 為狀態。</summary>
    public bool IsRegister() => Area is "holdingRegister" or "inputRegister";
}

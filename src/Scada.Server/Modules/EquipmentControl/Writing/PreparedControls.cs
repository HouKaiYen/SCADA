using System.IO.BACnet;
using Scada.Server.Modules.EquipmentControl.Targets;
using Scada.Server.Modules.EquipmentControl.ValueEncoding;

namespace Scada.Server.Modules.EquipmentControl.Writing;

internal sealed record ModbusWrite(ModbusTarget Target, ControlPlan Plan);

internal sealed record BacnetWrite(BacnetTarget Target, BacnetValue Value);

/// <summary>已通過檢查、等待寫入的一筆命令。</summary>
internal sealed record Prepared(EquipmentControlAudit Audit, EquipmentCommandSource Source, Target Target,
    string FeedbackAddress, TimeSpan Timeout, ModbusWrite? Modbus = null, BacnetWrite? Bacnet = null)
{
    public DeviceTarget? Equipment => (DeviceTarget?)Modbus?.Target ?? Bacnet?.Target;
}

using System.IO.BACnet;
using Scada.Server.Modules.Communication.Bacnet;
using Scada.Server.Modules.Communication.Modbus;
using Scada.Server.Modules.Equipment;
using Scada.Server.Modules.Points;

namespace Scada.Server.Modules.EquipmentControl.Writing;

/// <summary>
/// 設備點位的控制目標：點位的解碼規則反推要寫入的內容。授權與稽核以設備為單位。
/// </summary>
internal abstract record DeviceTarget(Guid PointId, Guid EquipmentId, PointDecodingRule Rule, bool Pulse,
    Guid FeedbackPointId, TimeSpan Timeout, bool HasStates)
{
    protected static TimeSpan FeedbackTimeout(EquipmentPoint setting) =>
        TimeSpan.FromMilliseconds(Math.Clamp(setting.FeedbackTimeoutMs ?? 1000, 100, 60000));
}

/// <summary>寫到起始位址所在模組的連線與 Unit ID。</summary>
internal sealed record ModbusTarget(EquipmentPoint Setting, PointDecodingRule Rule, ModbusConnection Connection,
    ModbusDevice Module, ModbusPoint Start, bool HasStates)
    : DeviceTarget(Setting.PointId, Setting.EquipmentId, Rule, Setting.Pulse,
        Setting.FeedbackPointId ?? Setting.PointId, FeedbackTimeout(Setting), HasStates);

internal sealed record BacnetTarget(EquipmentPoint Setting, PointDecodingRule Rule, BacnetDevice Device,
    BacnetPoint Object, bool HasStates)
    : DeviceTarget(Setting.PointId, Setting.EquipmentId, Rule, Setting.Pulse,
        Setting.FeedbackPointId ?? Setting.PointId, FeedbackTimeout(Setting), HasStates);

/// <summary>模擬點位的控制目標。</summary>
internal sealed record Target(Guid PointId, Guid DeviceId, string Address);

internal sealed record ModbusWrite(ModbusTarget Target, ControlPlan Plan);

internal sealed record BacnetWrite(BacnetTarget Target, BacnetValue Value);

/// <summary>已通過檢查、等待寫入的一筆命令。</summary>
internal sealed record Prepared(EquipmentControlAudit Audit, EquipmentCommandSource Source, Target Target,
    string FeedbackAddress, TimeSpan Timeout, ModbusWrite? Modbus = null, BacnetWrite? Bacnet = null)
{
    public DeviceTarget? Equipment => (DeviceTarget?)Modbus?.Target ?? Bacnet?.Target;
}

using Scada.Server.Modules.Acquisition.Bacnet;
using Scada.Server.Modules.Acquisition.Decoding;
using Scada.Server.Modules.Acquisition.Modbus;
using Scada.Server.Modules.Equipment;

namespace Scada.Server.Modules.EquipmentControl.Targets;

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

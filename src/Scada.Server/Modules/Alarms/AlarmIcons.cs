using System.Collections.Frozen;

namespace Scada.Server.Modules.Alarms;

/// <summary>
/// 警報群組可保存的圖示代號；須與前端圖示選擇器的清單（web/src/features/equipment/model/icons.ts）一致，由測試比對。
/// </summary>
internal static class AlarmIcons
{
    public static readonly FrozenSet<string> Known = FrozenSet.ToFrozenSet(
    [
        "acSwitch", "alarmHorn", "areaLight", "ats", "breaker", "camera", "carbonMonoxide", "door", "elevator",
        "elevatorDown", "elevatorUp", "fan", "fault", "filter", "flood", "gasLeak", "generator", "glassBreak",
        "infrared", "intercom", "light", "meter", "normal", "oilLevel", "pointLight", "power", "pump", "pushButton",
        "shutter", "sos", "switch", "temperature", "voltage", "waterLeak", "waterLevel", "waterMeter", "window",
    ], StringComparer.Ordinal);
}

using Scada.Server.Modules.Points;
using Scada.Server.Modules.Alarms.Detection;

namespace Scada.Server.Modules.Alarms.PointRules;

/// <summary>多狀態點位未自訂警報文字時的預設文字：等級-頁面-設備名稱-狀態（沒有頁面的設備略過頁面）。</summary>
internal static class StateAlarmText
{
    /// <summary>警報事件與規則名稱的長度上限。</summary>
    private const int MaxLength = 160;

    public static string Compose(int priority, string? pageName, string equipmentName, string stateText)
    {
        string text = string.Join('-', new[] { AlarmLevels.NameOf(priority), pageName, equipmentName, stateText }
            .Where(part => !string.IsNullOrEmpty(part)));
        return text.Length <= MaxLength ? text : text[..MaxLength];
    }
}

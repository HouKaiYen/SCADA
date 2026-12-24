using System.Globalization;

namespace Scada.Server.Modules.EquipmentControl.ControlGroups;

/// <summary>
/// 調光或色溫點位目前的設定：無段把顯示值範圍 From–To（調光 0–100%、色溫為 K）對應到寫入值範圍 Min–Max，按鍵為各檔位的寫入值。
/// </summary>
internal sealed record ValueScale(bool Stepless, double Min, double Max, ValueStep[] Steps, double From = 0, double To = 100,
    string Unit = "%");

/// <summary>按鍵式調光或色溫的一個檔位。</summary>
internal sealed record ValueStep(double Value, string Name);

/// <summary>調光與色溫的顯示值與寫入值互換。</summary>
internal static class GroupValues
{
    /// <summary>
    /// 無段把顯示值換算到寫入值範圍並取整數；按鍵須是其中一個檔位；其他點位原值。不合法時為 null。
    /// </summary>
    public static double? ToRaw(double value, ValueScale? scale)
    {
        if (!double.IsFinite(value))
        {
            return null;
        }

        if (scale is null)
        {
            return value;
        }

        if (!scale.Stepless)
        {
            return scale.Steps.Any(step => step.Value == value) ? value : null;
        }

        return value >= scale.From && value <= scale.To && scale.To > scale.From
            ? Math.Round(scale.Min + ((scale.Max - scale.Min) * (value - scale.From) / (scale.To - scale.From)),
                MidpointRounding.AwayFromZero)
            : null;
    }

    /// <summary>寫入值在畫面上的說法：無段為百分比或 K 值，按鍵為檔位名稱；超出設定範圍或其他點位為 null。</summary>
    public static string? ToText(double raw, ValueScale? scale)
    {
        if (scale is null)
        {
            return null;
        }

        if (!scale.Stepless)
        {
            return scale.Steps.FirstOrDefault(step => step.Value == raw)?.Name;
        }

        return scale.Max > scale.Min && raw >= scale.Min && raw <= scale.Max
            ? Math.Round(scale.From + ((scale.To - scale.From) * (raw - scale.Min) / (scale.Max - scale.Min)),
                MidpointRounding.AwayFromZero).ToString(CultureInfo.InvariantCulture) + scale.Unit
            : null;
    }
}

namespace Scada.Server.Modules.EquipmentControl.ControlGroups;

/// <summary>
/// 調光或色溫點位目前的設定：無段把顯示值範圍 From–To（調光 0–100%、色溫為 K）對應到寫入值範圍 Min–Max，按鍵為各檔位的寫入值。
/// </summary>
internal sealed record ValueScale(bool Stepless, double Min, double Max, double[] Steps, double From = 0, double To = 100);

/// <summary>把群組成員保存的顯示值換成寫入值。</summary>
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
            return scale.Steps.Contains(value) ? value : null;
        }

        return value >= scale.From && value <= scale.To && scale.To > scale.From
            ? Math.Round(scale.Min + ((scale.Max - scale.Min) * (value - scale.From) / (scale.To - scale.From)),
                MidpointRounding.AwayFromZero)
            : null;
    }
}

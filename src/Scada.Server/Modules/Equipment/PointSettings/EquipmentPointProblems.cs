using Scada.Server.Modules.Equipment.AlarmSettings;
using static Scada.Server.Modules.Equipment.PointSettings.EquipmentPointPlanner;

namespace Scada.Server.Modules.Equipment.PointSettings;

/// <summary>點位設定的問題轉為欄位路徑與可直接顯示的中文訊息。</summary>
internal static class EquipmentPointProblems
{
    /// <summary>驗證問題轉為欄位路徑（例如 points[3].addressId）與可直接顯示的中文訊息。</summary>
    public static ValidationFailure ToFailure(List<Problem> problems, PointInput[] points)
    {
        Dictionary<Guid, int> indexes = [];
        for (int index = 0; index < points.Length; index++)
        {
            if (points[index].Id is Guid id)
            {
                indexes.TryAdd(id, index);
            }
        }

        ValidationFailure failure = new() { Details = problems };
        foreach (Problem problem in problems)
        {
            bool pointLevel = problem.Code is not ("invalidRunPoint" or "invalidCardRows" or "invalidLighting");
            string path = pointLevel && problem.PointId is Guid id && indexes.TryGetValue(id, out int index)
                ? problem.Field is null ? $"points[{index}]" : $"points[{index}].{problem.Field}"
                : pointLevel ? "points" : problem.Field ?? "";
            failure.Add(path, Message(problem));
        }
        return failure;
    }

    private static string Message(Problem problem) => problem switch
    {
        { Code: "missingRegister", Detail: MissingRegister missing } =>
            $"需要連續的暫存器，尚未建立 {ModbusAddressText(missing.Area, missing.Address)}",
        { Code: "conflict", Detail: Holder { EquipmentName: string equipment } holder } =>
            $"位址已被「{equipment}」的「{holder.PointName}」使用",
        { Code: "conflict", Detail: Holder holder } => $"位址已被「{holder.PointName}」使用",
        { Code: "invalidControl", Field: "writable" } => "此位址不能寫入，只有 Coil、Holding Register 與 BACnet 的輸出、值物件可設為可控制",
        { Code: "invalidControl" } => "按鈕式控制、實際值與逾時只能用在可控制的點位，逾時須為 100–60000 毫秒",
        { Code: "invalidPoint" } => "點位資料不完整：識別碼不可重複，名稱（160 字以內）、位址與解碼方式必填",
        { Code: "pointTaken" } => "點位識別碼已被其他點位使用",
        { Code: "invalidSettings" } => "圖示、顯示文字、單位、代碼進位或歷史儲存設定不正確",
        { Code: "invalidState" } => "狀態代碼不正確：只有代碼對照可設定，代碼不可重複、文字不可空白、等級只能是重大、一般或提示，開代碼最多一個",
        { Code: "invalidAlarm" } => "警報設定不正確：條件須符合點位類型，數值點位須填門檻，警報文字不可空白",
        { Code: "unknownAddress" } => "通訊位址不存在",
        { Code: "unknownSource" } => "小數位或放大倍率的來源位址不存在",
        { Code: "bacnetSource" } => "BACnet 物件不可作為小數位或放大倍率的來源",
        { Code: "addressArea" } => "解碼方式與位址類型不符：位元位址只能直接讀取，暫存器才能用數值、暫存器位元或代碼對照；BACnet 依物件類型決定",
        { Code: "multiStateCode" } => "BACnet 多狀態物件的代碼須自 1 起",
        { Code: "invalidDecoding" } => "解碼設定不正確",
        { Code: "invalidFeedback" } => "實際值必須是此設備的其他點位",
        { Code: "invalidAlarmTarget" } => AlarmTargetRules.Message,
        { Code: "invalidRunPoint" } => "運轉狀態點位必須是此設備的唯讀點位",
        { Code: "invalidCardRows" } => "卡片排列包含不存在或重複的點位",
        { Code: "invalidLighting", Field: "lighting" } => "只有照明子系統的設備可以設定照明功能",
        { Code: "invalidLighting", Field: "lighting.switchPointId" } => "開關控制必須是此設備的可控制點位",
        { Code: "invalidLighting", Field: "lighting.dimmer.mode" } => "調光方式只能是無段或按鍵",
        { Code: "invalidLighting", Field: "lighting.dimmer.pointId" } => "調光點位必須是此設備的可控制點位，且不能與開關控制相同",
        { Code: "invalidLighting", Field: "lighting.dimmer.range" } => "無段調光的最小值必須小於最大值",
        { Code: "invalidLighting", Field: "lighting.dimmer.steps" } => "按鍵調光需要 2 到 12 個檔位，名稱不超過 40 字，寫入的值不可重複",
        { Code: "invalidLighting", Field: "lighting.colorTemp.mode" } => "色溫方式只能是無段或按鍵",
        { Code: "invalidLighting", Field: "lighting.colorTemp.pointId" } => "色溫點位必須是此設備的可控制點位，且不能與開關控制或調光相同",
        { Code: "invalidLighting", Field: "lighting.colorTemp.range" } => "無段色溫的最小寫入值必須小於最大寫入值，且兩端都要填對應的色溫",
        { Code: "invalidLighting", Field: "lighting.colorTemp.steps" } => "按鍵色溫需要 2 到 12 個檔位，名稱不超過 40 字，每檔都要有色溫，寫入的值不可重複",
        _ => "點位設定不正確"
    };

    /// <summary>Modbus 慣用位址寫法：Coil 00001、Discrete Input 10001、Input Register 30001、Holding Register 40001。</summary>
    private static string ModbusAddressText(string area, int address)
    {
        string prefix = area switch
        {
            "coil" => "0",
            "discreteInput" => "1",
            "inputRegister" => "3",
            "holdingRegister" => "4",
            _ => ""
        };
        int number = address + 1;
        return prefix + number.ToString(number > 9999 ? "D5" : "D4", System.Globalization.CultureInfo.InvariantCulture);
    }
}

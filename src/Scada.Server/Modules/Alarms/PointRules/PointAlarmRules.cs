using Scada.Server.Modules.Equipment;

namespace Scada.Server.Modules.Alarms.PointRules;

/// <summary>由點位警報設定推得應有的警報規則。</summary>
internal static class PointAlarmRules
{
    /// <summary>點位警報應有的一條規則；多狀態點位每個有等級的代碼一條，Code 為該代碼。</summary>
    internal sealed record Desired(Guid PointId, long? Code, string Name, string Category, int Priority,
        string PagePath, string Condition, double ActiveValue, double? Threshold, bool HasArming);

    /// <summary>
    /// 點位警報對應的規則：數位與數值點位一條（名稱為警報文字、優先級為等級），多狀態點位每個有等級的代碼一條，
    /// 名稱為「警報文字：狀態」，警報文字留白時為「等級-頁面-設備名稱-狀態」。
    /// 跳轉頁面為設備所在子系統的圖控頁面。
    /// </summary>
    public static List<Desired> Of(EquipmentItem item, string? pageName,
        IEnumerable<PointAlarmSettings> points)
    {
        string page = $"/monitoring/subsystems/{item.SubsystemId}" + (item.PageId is null ? "" : $"?page={item.PageId}");
        List<Desired> desired = [];
        foreach (PointAlarmSettings point in points.Where(point => point.Enabled))
        {
            Guid id = point.PointId;
            string text = point.Text.Trim();
            bool arming = point.HasArming;
            switch (point.Condition)
            {
                case "on":
                case "off":
                    desired.Add(new(id, null, text, item.SubsystemId, point.Level, page, "equals",
                        point.Condition == "on" ? 1 : 0, null, arming));
                    break;
                case "above":
                case "below":
                    desired.Add(new(id, null, text, item.SubsystemId, point.Level, page, point.Condition,
                        0, (double)point.Threshold!.Value, arming));
                    break;
                case "code":
                    desired.AddRange(point.States.Where(state => state.Level is not null).Select(state =>
                        new Desired(id, state.Code,
                            text.Length > 0 ? $"{text}：{state.Text.Trim()}"
                                : StateAlarmText.Compose(state.Level!.Value, pageName, item.Name, state.Text.Trim()),
                            item.SubsystemId, state.Level!.Value, page, "equals", state.Code, null, arming)));
                    break;
            }
        }

        return desired;
    }
}

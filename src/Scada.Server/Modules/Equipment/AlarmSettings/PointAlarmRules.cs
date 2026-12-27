using Scada.Server.Modules.Alarms.Detection;
using Scada.Server.Modules.Equipment.PointSettings;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Site;

namespace Scada.Server.Modules.Equipment.AlarmSettings;

/// <summary>由點位警報設定推得應有的警報規則；點位儲存與群組儲存共用。</summary>
internal sealed class PointAlarmRules(ScadaDbContext database, EquipmentPointStore store) : IPointAlarmRules
{
    internal sealed record State(long Code, string Text, short? Level);
    internal sealed record Settings(Guid PointId, bool Enabled, string Condition, decimal? Threshold, string Text,
        short Level, bool HasArming, State[] States);

    public async Task SyncAsync(Guid[] pointIds, CancellationToken token)
    {
        var cards = await database.Set<EquipmentPoint>().AsNoTracking()
            .Where(card => pointIds.Contains(card.PointId))
            .Select(card => new { card.PointId, card.EquipmentId }).ToListAsync(token);
        Guid[] equipmentIds = [.. cards.Select(card => card.EquipmentId).Distinct()];
        List<EquipmentItem> equipment = await database.Set<EquipmentItem>().AsNoTracking()
            .Where(item => equipmentIds.Contains(item.Id)).ToListAsync(token);
        Guid[] pageIds = [.. equipment.Select(item => item.PageId).OfType<Guid>().Distinct()];
        Dictionary<Guid, string> pageNames = await database.Set<SitePage>().AsNoTracking()
            .Where(page => pageIds.Contains(page.Id)).ToDictionaryAsync(page => page.Id, page => page.Name, token);
        Dictionary<Guid, PointAlarm> alarms = await database.Set<PointAlarm>().AsNoTracking()
            .Where(alarm => pointIds.Contains(alarm.PointId)).ToDictionaryAsync(alarm => alarm.PointId, token);
        ILookup<Guid, PointState> states = (await database.Set<PointState>().AsNoTracking()
            .Where(state => pointIds.Contains(state.PointId)).OrderBy(state => state.Code).ToListAsync(token))
            .ToLookup(state => state.PointId);

        List<EquipmentPointStore.DesiredAlarm> desired = [];
        foreach (EquipmentItem item in equipment)
        {
            string? pageName = item.PageId is Guid page ? pageNames.GetValueOrDefault(page) : null;
            desired.AddRange(Desired(item, pageName,
                cards.Where(card => card.EquipmentId == item.Id && alarms.ContainsKey(card.PointId)).Select(card =>
                {
                    PointAlarm alarm = alarms[card.PointId];
                    return new Settings(card.PointId, alarm.Enabled, alarm.Condition, alarm.Threshold, alarm.Text,
                        alarm.Level, alarm.ArmingSwitch,
                        [.. states[card.PointId].Select(state => new State(state.Code, state.Text, state.Level))]);
                })));
        }

        await store.SyncAlarmsAsync(pointIds, desired, token);
    }

    /// <summary>
    /// 點位警報對應的規則：數位與數值點位一條（名稱為警報文字、優先級為等級），多狀態點位每個有等級的代碼一條，
    /// 名稱為「警報文字：狀態」，警報文字留白時為「等級-頁面-設備名稱-狀態」。
    /// 跳轉頁面為設備所在子系統的圖控頁面。
    /// </summary>
    public static List<EquipmentPointStore.DesiredAlarm> Desired(EquipmentItem item, string? pageName,
        IEnumerable<Settings> points)
    {
        string page = $"/monitoring/subsystems/{item.SubsystemId}" + (item.PageId is null ? "" : $"?page={item.PageId}");
        List<EquipmentPointStore.DesiredAlarm> desired = [];
        foreach (Settings point in points.Where(point => point.Enabled))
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
                        new EquipmentPointStore.DesiredAlarm(id, state.Code,
                            text.Length > 0 ? $"{text}：{state.Text.Trim()}"
                                : StateAlarmText.Compose(state.Level!.Value, pageName, item.Name, state.Text.Trim()),
                            item.SubsystemId, state.Level!.Value, page, "equals", state.Code, null, arming)));
                    break;
            }
        }

        return desired;
    }
}

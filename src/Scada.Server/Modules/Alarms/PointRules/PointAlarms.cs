using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Equipment;
using Scada.Server.Modules.Site;

namespace Scada.Server.Modules.Alarms.PointRules;

/// <summary>讓警報規則與點位警報設定、群組成員一致；點位儲存與群組儲存共用，呼叫端負責交易。</summary>
internal sealed class PointAlarms(ScadaDbContext database, AlarmRuleRemoval removal) : IPointAlarms
{
    /// <summary>依已儲存的點位警報設定重建；在呼叫端的交易內執行。</summary>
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

        List<PointAlarmRules.Desired> desired = [];
        foreach (EquipmentItem item in equipment)
        {
            string? pageName = item.PageId is Guid page ? pageNames.GetValueOrDefault(page) : null;
            desired.AddRange(PointAlarmRules.Of(item, pageName,
                cards.Where(card => card.EquipmentId == item.Id && alarms.ContainsKey(card.PointId)).Select(card =>
                {
                    PointAlarm alarm = alarms[card.PointId];
                    return new PointAlarmSettings(card.PointId, alarm.Enabled, alarm.Condition, alarm.Threshold, alarm.Text,
                        alarm.Level, alarm.ArmingSwitch,
                        [.. states[card.PointId].Select(state => new PointAlarmState(state.Code, state.Text, state.Level))]);
                })));
        }

        await WriteAsync(pointIds, desired, token);
    }

    public Task SyncAsync(EquipmentItem item, string? pageName, Guid[] pointIds,
        IEnumerable<PointAlarmSettings> settings, CancellationToken token) =>
        WriteAsync(pointIds, PointAlarmRules.Of(item, pageName, settings), token);

    public async Task DetachAsync(Guid[] pointIds, CancellationToken token)
    {
        Guid[] ruleIds = [.. await database.Set<AlarmRule>().Where(rule => rule.OriginPointId != null
            && pointIds.Contains(rule.OriginPointId.Value)).Select(rule => rule.Id).ToListAsync(token)];
        await database.Set<AlarmSource>().Where(source => pointIds.Contains(source.PointId) || ruleIds.Contains(source.RuleId))
            .ExecuteDeleteAsync(token);
        // 刪除的點位離開群組；清單改變，開著舊畫面的人儲存時要重新讀取
        if (await database.Set<AlarmGroupMember>().Where(member => pointIds.Contains(member.PointId))
            .ExecuteDeleteAsync(token) > 0)
        {
            await database.Set<AlarmGroupRevision>().ExecuteUpdateAsync(
                update => update.SetProperty(item => item.Revision, item => item.Revision + 1), token);
        }
        await removal.RemoveAsync(ruleIds, token);
    }

    public Task PublishAsync() => removal.PublishAsync();

    /// <summary>
    /// 讓這些點位的警報規則與設定一致：新增或更新需要的規則與來源，不再需要的規則移除。
    /// 加入警報群組的點位警報寫成群組規則的來源，沒有群組的寫成單點規則；手動規則不受影響。
    /// </summary>
    private async Task WriteAsync(Guid[] pointIds, IReadOnlyList<PointAlarmRules.Desired> desired, CancellationToken token)
    {
        // 與群組儲存依序進行，避免依舊的成員清單寫出單點規則
        await database.Database
            .SqlQuery<int>($"SELECT revision AS \"Value\" FROM scada_alarm_group_revision WHERE singleton FOR UPDATE")
            .SingleAsync(token);
        Dictionary<(Guid, long?), Guid> memberOf = await database.Set<AlarmGroupMember>().AsNoTracking()
            .Where(member => pointIds.Contains(member.PointId))
            .ToDictionaryAsync(member => (member.PointId, member.Code), member => member.RuleId, token);
        List<AlarmRule> existing = await database.Set<AlarmRule>().Where(rule => rule.OriginPointId != null
            && pointIds.Contains(rule.OriginPointId.Value)).ToListAsync(token);
        Dictionary<(Guid, long?), AlarmRule> byKey = existing.ToDictionary(rule => (rule.OriginPointId!.Value, rule.OriginCode));
        List<AlarmSource> sources = [];
        foreach (PointAlarmRules.Desired alarm in desired)
        {
            if (memberOf.TryGetValue((alarm.PointId, alarm.Code), out Guid groupRuleId))
            {
                sources.Add(new AlarmSource(groupRuleId, alarm.PointId, alarm.ActiveValue, alarm.Condition, alarm.Threshold,
                    alarm.HasArming));
                continue;
            }

            Guid ruleId;
            AlarmRule rule;
            if (byKey.TryGetValue((alarm.PointId, alarm.Code), out AlarmRule? current))
            {
                ruleId = current.Id;
                rule = current with { Name = alarm.Name, Category = alarm.Category, Priority = alarm.Priority, PagePath = alarm.PagePath };
                database.Entry(current).CurrentValues.SetValues(rule);
                byKey.Remove((alarm.PointId, alarm.Code));
            }
            else
            {
                ruleId = Guid.NewGuid();
                database.Add(new AlarmRule(ruleId, alarm.Name, alarm.Category, alarm.Priority, alarm.PagePath, alarm.PointId, alarm.Code));
            }

            sources.Add(new AlarmSource(ruleId, alarm.PointId, alarm.ActiveValue, alarm.Condition, alarm.Threshold, alarm.HasArming));
        }

        // 只重建點位產生的規則與警報群組的來源；點位在手動規則中的來源保留
        Guid[] owned = [.. existing.Select(rule => rule.Id)];
        await database.Set<AlarmSource>().Where(source => owned.Contains(source.RuleId)
            || (pointIds.Contains(source.PointId)
                && database.Set<AlarmGroup>().Any(group => group.RuleId == source.RuleId))).ExecuteDeleteAsync(token);
        await database.SaveChangesAsync(token);
        database.AddRange(sources);
        await database.SaveChangesAsync(token);
        await removal.RemoveAsync([.. byKey.Values.Select(rule => rule.Id)], token);
        await AssignGroupSubsystemsAsync([.. memberOf.Values.Distinct()], token);
    }

    /// <summary>群組規則的分類是成員所屬子系統（事件的可見範圍依此判斷）；跨子系統時取識別碼最小的成員。</summary>
    private async Task AssignGroupSubsystemsAsync(Guid[] ruleIds, CancellationToken token)
    {
        foreach (Guid ruleId in ruleIds)
        {
            string? subsystem = await (from member in database.Set<AlarmGroupMember>()
                                       join point in database.Set<EquipmentPoint>() on member.PointId equals point.PointId
                                       join equipment in database.Set<EquipmentItem>() on point.EquipmentId equals equipment.Id
                                       where member.RuleId == ruleId
                                       orderby member.PointId
                                       select equipment.SubsystemId).FirstOrDefaultAsync(token);
            if (subsystem is not null)
            {
                await database.Set<AlarmRule>().Where(rule => rule.Id == ruleId)
                    .ExecuteUpdateAsync(update => update.SetProperty(rule => rule.Category, subsystem), token);
            }
        }
    }
}

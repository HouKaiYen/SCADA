using Scada.Server.Modules.Points;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Equipment;
using Scada.Server.Modules.Site;

namespace Scada.Server.Modules.Alarms.Detection;

/// <summary>
/// 連動產生的警報與一般警報走同一套事件、確認與推送；每個動作節點對應一條沒有來源點位的警報規則，
/// 因此不由警報背景工作判斷。
/// </summary>
internal sealed class AutomationAlarms(ScadaDbContext database, AlarmOccurrences occurrences, TimeProvider clock,
    AlarmRuleRemoval removal)
    : IAutomationAlarms
{
    /// <summary>規則引用的對象都沒有子系統時使用。</summary>
    internal const string FallbackSubsystem = "safety";

    public async Task RaiseAsync(AutomationAlarm alarm, CancellationToken token)
    {
        if (await occurrences.IsActiveAsync(alarm.AlarmRuleId, token))
        {
            return;
        }

        List<(Guid PointId, EquipmentItem Equipment)> owners = [.. (await (
            from card in database.Set<EquipmentPoint>().AsNoTracking()
            join equipment in database.Set<EquipmentItem>().AsNoTracking() on card.EquipmentId equals equipment.Id
            where alarm.PointIds.Contains(card.PointId)
            select new { card.PointId, equipment }).ToListAsync(token)).Select(row => (row.PointId, row.equipment))];
        EquipmentItem? owner = alarm.PointIds.Select(id => owners.FirstOrDefault(item => item.PointId == id).Equipment)
            .FirstOrDefault(item => item is not null);
        string subsystemId = owner?.SubsystemId
            ?? await database.Set<AlarmRule>().AsNoTracking().Where(rule => alarm.AlarmGroupIds.Contains(rule.Id))
                .OrderBy(rule => rule.Id).Select(rule => rule.Category).FirstOrDefaultAsync(token)
            ?? FallbackSubsystem;
        string? pageName = owner?.PageId is Guid pageId
            ? await database.Set<SitePage>().AsNoTracking().Where(page => page.Id == pageId).Select(page => page.Name)
                .SingleOrDefaultAsync(token)
            : null;
        int priority = AlarmLevels.PriorityOf(alarm.Level);

        AlarmRule rule = new(alarm.AlarmRuleId, alarm.Text, subsystemId, priority, null)
        {
            AutomationRuleId = alarm.AutomationRuleId
        };
        AlarmEvent occurrence = new()
        {
            Id = Guid.NewGuid(),
            RuleId = alarm.AlarmRuleId,
            RuleName = alarm.Text,
            RuleCategory = subsystemId,
            RaisedAt = clock.GetUtcNow().UtcDateTime,
            AlarmText = alarm.Text,
            Priority = priority,
            Level = alarm.Level,
            SubsystemId = subsystemId,
            SubsystemName = SubsystemCatalog.NameOf(subsystemId),
            PageId = owner?.PageId,
            PageName = pageName,
            EquipmentId = owner?.Id,
            EquipmentName = owner?.Name,
            AutomationRule = alarm.RuleName
        };
        await occurrences.RaiseAsync(rule, occurrence, token);
    }

    public Task RecoverAsync(Guid alarmRuleId, CancellationToken token) =>
        occurrences.RecoverAsync(database.Set<AlarmEvent>().Where(item => item.RuleId == alarmRuleId), token);

    public Task RecoverExceptAsync(IReadOnlyCollection<Guid> alarmRuleIds, CancellationToken token)
    {
        Guid[] kept = [.. alarmRuleIds];
        return occurrences.RecoverAsync(database.Set<AlarmEvent>().Where(item => item.RuleId != null
            && !kept.Contains(item.RuleId.Value)
            && database.Set<AlarmRule>().Any(rule => rule.Id == item.RuleId && rule.AutomationRuleId != null)), token);
    }

    public async Task RemoveRulesAsync(Guid automationRuleId, CancellationToken token)
    {
        await removal.RemoveAsync([.. await database.Set<AlarmRule>()
            .Where(rule => rule.AutomationRuleId == automationRuleId).Select(rule => rule.Id).ToListAsync(token)], token);
    }

    public Task PublishRemovedAsync() => removal.PublishAsync();
}

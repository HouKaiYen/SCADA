using Scada.Server.Modules.Equipment.AlarmSettings;
using System.Globalization;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Equipment;
using Scada.Server.Modules.Points;
using Scada.Server.Modules.Site;

namespace Scada.Server.Modules.Alarms.Detection;

/// <summary>
/// 警報事件產生當下的內容：等級、子系統、頁面、設備、點位、狀態、觸發值與警報文字。
/// 事件建立時一次寫入，之後改名或改設定都不更新。
/// </summary>
internal static class AlarmSnapshots
{
    /// <summary>一次警報產生：規則、觸發的來源（依點位識別碼排序）與當下各點位的工程值。</summary>
    internal sealed record Raise(Guid RuleId, IReadOnlyList<AlarmSource> Sources, IReadOnlyDictionary<Guid, double?> Values);

    /// <summary>點位警報的等級：1 重大、3 一般、5 提示；其他值不是點位警報等級。</summary>
    internal static string? LevelOf(int priority) => priority switch
    {
        1 => "重大",
        3 => "一般",
        5 => "提示",
        _ => null
    };

    /// <summary>卡片在觸發時顯示的值：多狀態為代碼文字，數位為開／關文字，數值為高於或低於門檻與單位。</summary>
    internal static string? StateTextOf(AlarmSource source, string? offText, string? onText, string? unit,
        IReadOnlyDictionary<long, string> codeTexts)
    {
        switch (source.Condition)
        {
            case "above":
            case "below":
                if (source.Threshold is not double limit)
                {
                    return null;
                }
                return (source.Condition == "above" ? "高於 " : "低於 ") + limit.ToString("0.###", CultureInfo.InvariantCulture) + unit;
            default:
                long code = (long)source.ActiveValue;
                if (codeTexts.TryGetValue(code, out string? text))
                {
                    return text;
                }
                string? plain = source.ActiveValue == 0 ? offText : onText;
                return string.IsNullOrWhiteSpace(plain) ? null : plain;
        }
    }

    /// <summary>建立這些警報的快照；規則已不存在的略過。</summary>
    public static async Task<Dictionary<Guid, AlarmEvent>> BuildAsync(ScadaDbContext database, IReadOnlyList<Raise> raises,
        DateTime raisedAt, CancellationToken cancellationToken)
    {
        if (raises.Count == 0)
        {
            return [];
        }

        Guid[] ruleIds = [.. raises.Select(item => item.RuleId).Distinct()];
        Dictionary<Guid, AlarmRule> rules = await database.Set<AlarmRule>().AsNoTracking()
            .Where(rule => ruleIds.Contains(rule.Id)).ToDictionaryAsync(rule => rule.Id, cancellationToken);
        HashSet<Guid> groups = [.. await database.Set<AlarmGroup>().Where(group => ruleIds.Contains(group.RuleId))
            .Select(group => group.RuleId).ToListAsync(cancellationToken)];
        Guid[] pointIds = [.. raises.Select(item => PointOf(item, rules.GetValueOrDefault(item.RuleId))).OfType<Guid>().Distinct()];
        Dictionary<Guid, string> pointNames = await database.Set<Point>().AsNoTracking()
            .Where(point => pointIds.Contains(point.Id)).ToDictionaryAsync(point => point.Id, point => point.Name, cancellationToken);
        Dictionary<Guid, EquipmentPoint> cards = await database.Set<EquipmentPoint>().AsNoTracking()
            .Where(point => pointIds.Contains(point.PointId)).ToDictionaryAsync(point => point.PointId, cancellationToken);
        // 警報文字留白的多狀態點位：以發生當下的頁面與設備名稱產生文字
        HashSet<Guid> defaultTexts = [.. await database.Set<PointAlarm>().AsNoTracking()
            .Where(alarm => pointIds.Contains(alarm.PointId) && alarm.Text == "")
            .Select(alarm => alarm.PointId).ToListAsync(cancellationToken)];
        Guid[] equipmentIds = [.. cards.Values.Select(card => card.EquipmentId).Distinct()];
        Dictionary<Guid, EquipmentItem> equipment = await database.Set<EquipmentItem>().AsNoTracking()
            .Where(item => equipmentIds.Contains(item.Id)).ToDictionaryAsync(item => item.Id, cancellationToken);
        Guid[] pageIds = [.. equipment.Values.Select(item => item.PageId).OfType<Guid>().Distinct()];
        Dictionary<Guid, string> pageNames = await database.Set<SitePage>().AsNoTracking()
            .Where(page => pageIds.Contains(page.Id)).ToDictionaryAsync(page => page.Id, page => page.Name, cancellationToken);
        ILookup<Guid, PointState> states = (await database.Set<PointState>().AsNoTracking()
            .Where(state => pointIds.Contains(state.PointId)).ToListAsync(cancellationToken)).ToLookup(state => state.PointId);

        Dictionary<Guid, AlarmEvent> events = [];
        foreach (Raise raise in raises)
        {
            if (!rules.TryGetValue(raise.RuleId, out AlarmRule? rule))
            {
                continue;
            }

            Guid? pointId = PointOf(raise, rule);
            EquipmentItem? owner = pointId is Guid id && cards.TryGetValue(id, out EquipmentPoint? card)
                && equipment.TryGetValue(card.EquipmentId, out EquipmentItem? found) ? found : null;
            string subsystemId = owner?.SubsystemId ?? rule.Category;
            AlarmSource? source = pointId is null ? null : raise.Sources.FirstOrDefault(item => item.PointId == pointId);
            EquipmentPoint? shown = pointId is Guid key ? cards.GetValueOrDefault(key) : null;
            Dictionary<long, string> codeTexts = pointId is Guid stateKey
                ? states[stateKey].ToDictionary(state => state.Code, state => state.Text) : [];
            string alarmText = rule.Name;
            if (owner is not null && rule.OriginCode is long code && defaultTexts.Contains(rule.OriginPointId!.Value)
                && codeTexts.TryGetValue(code, out string? stateName))
            {
                alarmText = StateAlarmText.Compose(rule.Priority,
                    owner.PageId is Guid ownerPage ? pageNames.GetValueOrDefault(ownerPage) : null, owner.Name, stateName);
            }

            events[raise.RuleId] = new AlarmEvent
            {
                Id = Guid.NewGuid(),
                RuleId = raise.RuleId,
                RuleName = rule.Name,
                RuleCategory = rule.Category,
                RulePagePath = rule.PagePath,
                RaisedAt = raisedAt,
                AlarmText = alarmText,
                Priority = rule.Priority,
                Level = rule.OriginPointId is null && !groups.Contains(rule.Id) ? null : LevelOf(rule.Priority),
                SubsystemId = subsystemId,
                SubsystemName = SiteConfigurationService.SubsystemNameOf(subsystemId),
                PageId = owner?.PageId,
                PageName = owner?.PageId is Guid page ? pageNames.GetValueOrDefault(page) : null,
                EquipmentId = owner?.Id,
                EquipmentName = owner?.Name,
                PointId = pointId,
                PointName = pointId is Guid named ? pointNames.GetValueOrDefault(named) : null,
                StateText = source is null ? null : StateTextOf(source, shown?.OffText, shown?.OnText, shown?.Unit, codeTexts),
                TriggerValue = pointId is Guid valued ? raise.Values.GetValueOrDefault(valued) : null
            };
        }

        return events;
    }

    /// <summary>事件的主要點位：點位產生的規則為其來源點位；群組警報只有一個觸發點位時為該點位，否則沒有。</summary>
    private static Guid? PointOf(Raise raise, AlarmRule? rule)
    {
        if (rule?.OriginPointId is Guid origin)
        {
            return origin;
        }

        Guid[] triggered = [.. raise.Sources.Select(source => source.PointId).Distinct()];
        return triggered.Length == 1 ? triggered[0] : null;
    }
}

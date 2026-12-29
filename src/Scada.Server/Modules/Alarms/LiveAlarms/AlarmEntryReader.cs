using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Alarms.AlarmGroups;
using Scada.Server.Modules.Points;
using Scada.Server.Modules.Site;

namespace Scada.Server.Modules.Alarms.LiveAlarms;

/// <summary>組出警報事件的查詢：可見範圍、篩選條件與觸發來源，供清單、則數、統計與確認共用。</summary>
internal sealed class AlarmEntryReader(ScadaDbContext database)
{
    public static IQueryable<AlarmEntry> Entries(ScadaDbContext database) =>
        // 只讀事件保存的快照；規則移除後事件仍要查得到
        from occurrence in database.Set<AlarmEvent>().AsNoTracking()
        select new AlarmEntry
        {
            Id = occurrence.Id,
            RuleId = occurrence.RuleId,
            Name = occurrence.AlarmText ?? occurrence.RuleName,
            Category = occurrence.RuleCategory,
            Priority = occurrence.Priority!.Value,
            PagePath = occurrence.RulePagePath,
            RaisedAt = occurrence.RaisedAt,
            RecoveredAt = occurrence.RecoveredAt,
            AcknowledgedAt = occurrence.AcknowledgedAt,
            AcknowledgedBy = occurrence.AcknowledgedBy,
            Incomplete = occurrence.Incomplete,
            TriggeredPointIds = occurrence.TriggeredPointIds,
            AlarmText = occurrence.AlarmText ?? occurrence.RuleName,
            Level = occurrence.Level,
            Rank = occurrence.Level == AlarmLevels.Critical ? 0 : occurrence.Level == AlarmLevels.Notice ? 2 : 1,
            SubsystemId = occurrence.SubsystemId,
            SubsystemName = occurrence.SubsystemName,
            PageId = occurrence.PageId,
            PageName = occurrence.PageName,
            EquipmentId = occurrence.EquipmentId,
            EquipmentName = occurrence.EquipmentName,
            PointId = occurrence.PointId,
            PointName = occurrence.PointName,
            StateText = occurrence.StateText,
            TriggerValue = occurrence.TriggerValue,
            Rule = occurrence.AutomationRule
        };

    /// <summary>
    /// 只留下可查看子系統的警報；與 <c>AlarmEvent</c> 推送同一規則：有所在頁面者依該子系統的頁面，
    /// 否則依快照的子系統，舊事件依規則分類。<paramref name="subsystems"/> 為 null 代表不受限。
    /// 群組警報另開放給看得到任一成員子系統的帳號；訪客不登入，只看事件所屬的公開子系統。
    /// </summary>
    public IQueryable<AlarmEntry> Visible(IQueryable<AlarmEntry> query, string[]? subsystems, bool visitor = false)
    {
        if (subsystems is null)
        {
            return query;
        }

        IQueryable<AlarmGroupScope.Member> members = AlarmGroupScope.Members(database);
        return query.Where(item => (subsystems.Contains(item.SubsystemId ?? item.Category)
                && (item.PageId == null || database.Set<SiteSubsystemPage>().Any(link =>
                    link.SubsystemId == (item.SubsystemId ?? item.Category) && link.PageId == item.PageId)))
            || (!visitor && members.Any(member => member.RuleId == item.RuleId && subsystems.Contains(member.SubsystemId))));
    }

    public IQueryable<AlarmEntry> Filtered(IQueryable<AlarmEntry> query, AlarmService.Filter filter)
    {
        (DateTimeOffset? from, DateTimeOffset? to, string? category, Guid[]? pointIds, Guid? deviceId, int? priority, string? level,
            string? subsystem, Guid? pageId, Guid? equipmentId, bool? acknowledged, bool? recovered) = filter;
        if (from is DateTimeOffset start)
        {
            query = query.Where(item => item.RaisedAt >= start.UtcDateTime);
        }
        if (to is DateTimeOffset end)
        {
            query = query.Where(item => item.RaisedAt <= end.UtcDateTime);
        }
        if (!string.IsNullOrWhiteSpace(category))
        {
            query = query.Where(item => item.Category == category);
        }
        if (pointIds is { Length: > 0 })
        {
            query = query.Where(item => item.TriggeredPointIds.Any(point => pointIds.Contains(point)));
        }
        if (acknowledged.HasValue)
        {
            query = query.Where(item => (item.AcknowledgedAt != null) == acknowledged.Value);
        }
        if (recovered.HasValue)
        {
            query = query.Where(item => (item.RecoveredAt != null) == recovered.Value);
        }
        if (deviceId.HasValue)
        {
            query = query.Where(item => database.Set<Point>()
                .Any(point => point.DeviceId == deviceId.Value && item.TriggeredPointIds.Contains(point.Id)));
        }
        if (priority.HasValue)
        {
            query = query.Where(item => item.Priority == priority.Value);
        }
        if (level is not null)
        {
            query = query.Where(item => item.Level == level);
        }
        if (!string.IsNullOrWhiteSpace(subsystem))
        {
            query = query.Where(item => item.SubsystemId == subsystem);
        }
        if (pageId.HasValue)
        {
            query = query.Where(item => item.PageId == pageId.Value);
        }
        if (equipmentId.HasValue)
        {
            query = query.Where(item => item.EquipmentId == equipmentId.Value);
        }

        return query;
    }

    /// <summary>可查看範圍內符合條件的即時警報；等級與子系統以畫面顯示的為準，舊事件依規則分類。</summary>
    public IQueryable<AlarmEntry> Open(AlarmService.Filter filter, string[]? visibleSubsystems, bool visitor)
    {
        IQueryable<AlarmEntry> query = Visible(Filtered(Entries(database), filter with { Level = null, Subsystem = null }),
                visibleSubsystems, visitor)
            .Where(item => item.RecoveredAt == null || item.AcknowledgedAt == null);
        if (filter.Level is string level)
        {
            query = query.Where(item => (item.Level ?? AlarmLevels.Normal) == level);
        }
        if (!string.IsNullOrWhiteSpace(filter.Subsystem))
        {
            query = query.Where(item => (item.SubsystemId ?? item.Category) == filter.Subsystem);
        }

        return query;
    }

    public static async Task<List<AlarmEntry>> AddSourcesAsync(ScadaDbContext database, IQueryable<AlarmEntry> query,
        CancellationToken cancellationToken)
    {
        List<AlarmEntry> entries = await query.ToListAsync(cancellationToken);
        IReadOnlyDictionary<Guid, string?> destinations = await AlarmDestinations.ResolveAsync(database,
            [.. entries.Select(entry => new AlarmDestinations.Source(entry.Id, entry.RuleId, entry.SubsystemId ?? entry.Category,
                entry.EquipmentId, entry.PageId, entry.PointId))], cancellationToken);
        foreach (AlarmEntry entry in entries)
        {
            entry.Href = destinations[entry.Id];
        }

        Guid[] ids = entries.SelectMany(entry => entry.TriggeredPointIds).Distinct().ToArray();
        if (ids.Length == 0)
        {
            return entries;
        }

        Dictionary<Guid, TriggeredSource> sources = await (
            from point in database.Set<Point>()
            join device in database.Set<Device>() on point.DeviceId equals device.Id
            where ids.Contains(point.Id)
            select new TriggeredSource(point.Id, point.Name, device.Id, device.Name))
            .ToDictionaryAsync(source => source.PointId, cancellationToken);
        foreach (AlarmEntry entry in entries)
        {
            entry.TriggeredSources = entry.TriggeredPointIds.Where(sources.ContainsKey).Select(id => sources[id]).ToArray();
        }
        return entries;
    }
}

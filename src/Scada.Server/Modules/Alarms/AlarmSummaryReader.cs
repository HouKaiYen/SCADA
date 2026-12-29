using Scada.Server.Modules.Alarms.LiveAlarms;
using Scada.Server.Modules.Points;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;

namespace Scada.Server.Modules.Alarms;

internal sealed record AlarmLevelTotal(string Level, int Count);

/// <summary>Name 為發生當時的子系統名稱，舊事件可能為 null。</summary>
internal sealed record AlarmSubsystemTotal(string? Id, string? Name, int Count);

internal sealed record AlarmTotal(string Name, string? EquipmentName, int Count);

/// <summary>AverageAckMinutes 為已確認警報由發生到確認的平均分鐘，沒有已確認的為 null；Top 為最常發生的 10 項。</summary>
internal sealed record AlarmSummary(int Total, int Unacknowledged, double? AverageAckMinutes,
    IReadOnlyList<AlarmLevelTotal> Levels, IReadOnlyList<AlarmSubsystemTotal> Subsystems, IReadOnlyList<AlarmTotal> Top);

/// <summary>一段期間內發生的警報統計，範圍與警報歷史相同。</summary>
internal sealed class AlarmSummaryReader(ScadaDbContext database, AlarmEntryReader reader)
{
    private const int TopAlarms = 10;

    public async Task<AlarmSummary> SummaryAsync(DateTime from, DateTime to, string[]? visibleSubsystems,
        CancellationToken token)
    {
        IQueryable<AlarmEntry> query = reader.Visible(AlarmEntryReader.Entries(database), visibleSubsystems)
            .Where(item => item.RaisedAt >= from && item.RaisedAt < to);
        var levels = await query.GroupBy(item => item.Rank)
            .Select(group => new
            {
                Rank = group.Key,
                Count = group.Count(),
                Unacknowledged = group.Count(item => item.AcknowledgedAt == null)
            })
            .ToListAsync(token);
        double? minutes = await query.Where(item => item.AcknowledgedAt != null)
            .AverageAsync(item => (double?)(item.AcknowledgedAt!.Value - item.RaisedAt).TotalMinutes, token);
        List<AlarmSubsystemTotal> subsystems = await query.GroupBy(item => item.SubsystemId ?? item.Category)
            .OrderByDescending(group => group.Count()).ThenBy(group => group.Key)
            .Select(group => new AlarmSubsystemTotal(group.Key, group.Max(item => item.SubsystemName), group.Count()))
            .ToListAsync(token);
        List<AlarmTotal> top = await query.GroupBy(item => new { Name = item.AlarmText ?? item.Name, item.EquipmentName })
            .OrderByDescending(group => group.Count()).ThenBy(group => group.Key.Name).ThenBy(group => group.Key.EquipmentName)
            .Take(TopAlarms)
            .Select(group => new AlarmTotal(group.Key.Name, group.Key.EquipmentName, group.Count()))
            .ToListAsync(token);
        return new(levels.Sum(level => level.Count), levels.Sum(level => level.Unacknowledged), minutes,
            [.. AlarmLevels.All.Select((level, rank) => new AlarmLevelTotal(level,
                levels.Find(row => row.Rank == rank)?.Count ?? 0))], subsystems, top);
    }
}

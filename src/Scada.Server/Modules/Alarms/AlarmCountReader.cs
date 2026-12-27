using Scada.Server.Modules.Points;
using Microsoft.EntityFrameworkCore;

namespace Scada.Server.Modules.Alarms;

/// <summary>各等級的即時警報則數。</summary>
internal sealed class AlarmCountReader(AlarmEntryReader reader)
{
    public async Task<OperationResult> CountAsync(AlarmService.Filter filter, string[]? visibleSubsystems, bool visitor,
        CancellationToken cancellationToken)
    {
        if (!filter.IsValid)
        {
            return OperationResult.Invalid;
        }

        var rows = await reader.Open(filter, visibleSubsystems, visitor)
            .GroupBy(item => item.Rank)
            .Select(group => new
            {
                Rank = group.Key,
                Active = group.Count(),
                Unacknowledged = group.Count(item => item.AcknowledgedAt == null),
                Through = group.Max(item => item.AcknowledgedAt == null ? item.RaisedAt : (DateTime?)null)
            })
            .ToListAsync(cancellationToken);
        return OperationResult.Completed(new AlarmService.AlarmCounts(rows.Max(row => row.Through),
            [.. AlarmLevels.All.Select((level, rank) => rows.Find(row => row.Rank == rank) is { } row
                ? new AlarmService.LevelCount(level, row.Active, row.Unacknowledged) : new AlarmService.LevelCount(level, 0, 0))]));
    }
}

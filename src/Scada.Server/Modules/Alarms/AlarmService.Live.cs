using Microsoft.EntityFrameworkCore;
using Scada.Server.Api;

namespace Scada.Server.Modules.Alarms;

/// <summary>即時警報：仍在觸發或尚未確認的事件。沒有分級的警報比照一般等級，與警報反應相同。</summary>
internal sealed partial class AlarmService
{
    /// <summary>一個等級的即時警報則數，其中尚未確認的另計。</summary>
    internal sealed record LevelCount(string Level, int Active, int Unacknowledged);

    /// <summary>
    /// 即時警報則數。Through 為計入的未確認警報中最晚的發生時間，全部確認時帶回，之後發生的警報不受影響；
    /// 沒有未確認警報時為 null。
    /// </summary>
    internal sealed record AlarmCounts(DateTime? Through, IReadOnlyList<LevelCount> Levels);

    internal sealed record AcknowledgedAlarms(int Acknowledged);

    /// <summary>
    /// 依等級由高到低、同等級由早到晚列出一批；<paramref name="after"/> 為上一批最後一則，接續其後，
    /// 不受讀取期間離開清單的警報影響。<paramref name="newest"/> 改為只看發生時間、最新的在前，不能接續。
    /// </summary>
    public async Task<OperationResult> LiveAsync(Filter filter, int? limit, Guid? after, bool newest,
        string[]? visibleSubsystems, string[]? visiblePages, bool visitor, CancellationToken cancellationToken)
    {
        int take = limit ?? DefaultTake;
        if (take is < 1 or > MaxTake || (newest && after is not null) || !filter.IsValid)
        {
            return OperationResult.Invalid;
        }

        IQueryable<AlarmEntry> query = Open(filter, visibleSubsystems, visitor);
        if (after is Guid previous)
        {
            // 排序依據發生後不會改變，因此接續位置以事件本身為準，即使它已離開清單
            var position = await Visible(Entries(database).Where(item => item.Id == previous), visibleSubsystems, visitor)
                .Select(item => new { item.Rank, item.RaisedAt })
                .SingleOrDefaultAsync(cancellationToken);
            if (position is null)
            {
                return OperationResult.Invalid;
            }

            query = query.Where(item => item.Rank > position.Rank
                || (item.Rank == position.Rank
                    && (item.RaisedAt > position.RaisedAt
                        || (item.RaisedAt == position.RaisedAt && item.Id.CompareTo(previous) > 0))));
        }

        query = newest
            ? query.OrderByDescending(item => item.RaisedAt).ThenByDescending(item => item.Id)
            : query.OrderBy(item => item.Rank)
                .ThenBy(item => item.RaisedAt).ThenBy(item => item.Id);
        List<AlarmEntry> entries = await AddSourcesAsync(database, query.Take(take), cancellationToken);
        ApplyPageAccess(entries, visiblePages);
        await RedactAsync(entries, visitor ? visibleSubsystems : null, cancellationToken);
        return OperationResult.Completed(entries);
    }

    public async Task<OperationResult> CountAsync(Filter filter, string[]? visibleSubsystems, bool visitor,
        CancellationToken cancellationToken)
    {
        if (!filter.IsValid)
        {
            return OperationResult.Invalid;
        }

        var rows = await Open(filter, visibleSubsystems, visitor)
            .GroupBy(item => item.Rank)
            .Select(group => new
            {
                Rank = group.Key,
                Active = group.Count(),
                Unacknowledged = group.Count(item => item.AcknowledgedAt == null),
                Through = group.Max(item => item.AcknowledgedAt == null ? item.RaisedAt : (DateTime?)null)
            })
            .ToListAsync(cancellationToken);
        return OperationResult.Completed(new AlarmCounts(rows.Max(row => row.Through),
            [.. Filter.Levels.Select((level, rank) => rows.Find(row => row.Rank == rank) is { } row
                ? new LevelCount(level, row.Active, row.Unacknowledged) : new LevelCount(level, 0, 0))]));
    }

    /// <summary>
    /// 以單一指令確認範圍內截至 <paramref name="through"/> 發生的警報；他人已確認的保留原紀錄。
    /// 完成後只通知一次，由各操作席重新讀取。
    /// </summary>
    public async Task<int> AcknowledgeAllAsync(Filter filter, DateTimeOffset through, string username,
        string[]? visibleSubsystems, CancellationToken cancellationToken)
    {
        DateTime last = through.UtcDateTime;
        DateTime timestamp = clock.GetUtcNow().UtcDateTime;
        IQueryable<Guid> waiting = Open(filter with { Acknowledged = false }, visibleSubsystems, visitor: false)
            .Where(item => item.RaisedAt <= last).Select(item => item.Id);
        int updated = await database.Set<AlarmEvent>()
            .Where(item => item.AcknowledgedAt == null && waiting.Contains(item.Id))
            .ExecuteUpdateAsync(setters => setters
                .SetProperty(item => item.AcknowledgedAt, timestamp)
                .SetProperty(item => item.AcknowledgedBy, username), cancellationToken);
        if (updated > 0)
        {
            await updates.AlarmsAcknowledgedAsync();
        }

        return updated;
    }

    /// <summary>可查看範圍內符合條件的即時警報；等級與子系統以畫面顯示的為準，舊事件依規則分類。</summary>
    private IQueryable<AlarmEntry> Open(Filter filter, string[]? visibleSubsystems, bool visitor)
    {
        IQueryable<AlarmEntry> query = Visible(Filtered(Entries(database), filter with { Level = null, Subsystem = null }),
                visibleSubsystems, visitor)
            .Where(item => item.RecoveredAt == null || item.AcknowledgedAt == null);
        if (filter.Level is string level)
        {
            query = query.Where(item => (item.Level ?? "一般") == level);
        }
        if (!string.IsNullOrWhiteSpace(filter.Subsystem))
        {
            query = query.Where(item => (item.SubsystemId ?? item.Category) == filter.Subsystem);
        }

        return query;
    }
}

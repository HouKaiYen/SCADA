using Scada.Server.Modules.Points;
using Scada.Server.Modules.Cameras;
using Scada.Server.Modules.Accounts;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Realtime;

namespace Scada.Server.Modules.Alarms.LiveAlarms;

/// <summary>
/// 警報清單、查詢與確認：單一事件、歷史與即時警報（仍在觸發或尚未確認的事件）、各等級則數。
/// 沒有分級的警報比照一般等級，與警報反應相同。
/// </summary>
internal sealed class AlarmService(ScadaDbContext database, IConfiguration configuration, RoleAccess access,
    AlarmEntryReader reader, TimeProvider clock, IRealtimeUpdates updates)
{
    /// <summary>警報查詢條件；等級為「重大、一般、提示」，子系統為子系統代碼。</summary>
    internal sealed record Filter(DateTimeOffset? From = null, DateTimeOffset? To = null, string? Category = null,
        Guid[]? PointIds = null, Guid? DeviceId = null, int? Priority = null, string? Level = null, string? Subsystem = null,
        Guid? PageId = null, Guid? EquipmentId = null, bool? Acknowledged = null, bool? Recovered = null)
    {
        /// <summary>一次最多查詢的點位數。</summary>
        private const int MaxPoints = 100;

        public bool IsValid => Priority is null or >= 1 and <= 5 && (Level is null || AlarmLevels.All.Contains(Level)) && !(From > To)
            && !(PointIds?.Length > MaxPoints);
    }

    /// <summary>一個等級的即時警報則數，其中尚未確認的另計。</summary>
    internal sealed record LevelCount(string Level, int Active, int Unacknowledged);

    /// <summary>
    /// 即時警報則數。Through 為計入的未確認警報中最晚的發生時間，全部確認時帶回，之後發生的警報不受影響；
    /// 沒有未確認警報時為 null。
    /// </summary>
    internal sealed record AlarmCounts(DateTime? Through, IReadOnlyList<LevelCount> Levels);

    internal sealed record AcknowledgedAlarms(int Acknowledged);

    private const int DefaultTake = 100;
    private const int MaxTake = 1000;

    public async Task<OperationResult> EventAsync(Guid id, bool canViewCamera, string[]? visibleSubsystems,
        string[]? visiblePages, bool visitor, CancellationToken cancellationToken)
    {
        List<AlarmEntry> entries = await AlarmEntryReader.AddSourcesAsync(database,
            reader.Visible(AlarmEntryReader.Entries(database).Where(item => item.Id == id), visibleSubsystems, visitor), cancellationToken);
        if (entries.Count == 0)
        {
            return OperationResult.Missing;
        }

        AlarmEntry alarm = entries[0];
        ApplyPageAccess(entries, visiblePages);
        await RedactAsync(entries, visitor ? visibleSubsystems : null, cancellationToken);
        const string prefix = "/events/";
        string? playlistPath = null;
        if (alarm.PagePath is string path && path.StartsWith(prefix, StringComparison.Ordinal)
            && canViewCamera)
        {
            playlistPath = CameraPlayback.PlaylistPath(path[prefix.Length..], configuration);
        }

        return OperationResult.Completed(new { alarm, playlistPath });
    }

    public async Task<OperationResult> HistoryAsync(Filter filter, int? limit, int? offset, string[]? visibleSubsystems,
        string[]? visiblePages, bool visitor, CancellationToken cancellationToken)
    {
        int take = limit ?? DefaultTake;
        int skip = offset ?? 0;
        if (take is < 1 or > MaxTake || skip < 0 || !filter.IsValid)
        {
            return OperationResult.Invalid;
        }

        List<AlarmEntry> entries = await AlarmEntryReader.AddSourcesAsync(database,
            reader.Visible(reader.Filtered(AlarmEntryReader.Entries(database), filter), visibleSubsystems, visitor)
                .OrderByDescending(item => item.RaisedAt).ThenByDescending(item => item.Id)
                .Skip(skip).Take(take),
            cancellationToken);
        ApplyPageAccess(entries, visiblePages);
        await RedactAsync(entries, visitor ? visibleSubsystems : null, cancellationToken);
        return OperationResult.Completed(entries);
    }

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

        IQueryable<AlarmEntry> query = reader.Open(filter, visibleSubsystems, visitor);
        if (after is Guid previous)
        {
            // 排序依據發生後不會改變，因此接續位置以事件本身為準，即使它已離開清單
            var position = await reader.Visible(AlarmEntryReader.Entries(database).Where(item => item.Id == previous), visibleSubsystems, visitor)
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
        List<AlarmEntry> entries = await AlarmEntryReader.AddSourcesAsync(database, query.Take(take), cancellationToken);
        ApplyPageAccess(entries, visiblePages);
        await RedactAsync(entries, visitor ? visibleSubsystems : null, cancellationToken);
        return OperationResult.Completed(entries);
    }

    /// <summary>各等級的即時警報則數。</summary>
    public async Task<OperationResult> CountAsync(Filter filter, string[]? visibleSubsystems, bool visitor,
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
        return OperationResult.Completed(new AlarmCounts(rows.Max(row => row.Through),
            [.. AlarmLevels.All.Select((level, rank) => rows.Find(row => row.Rank == rank) is { } row
                ? new LevelCount(level, row.Active, row.Unacknowledged) : new LevelCount(level, 0, 0))]));
    }

    /// <summary>確認單一警報事件。</summary>
    public async Task<OperationResult> AcknowledgeAsync(Guid id, string username, string[]? visibleSubsystems,
        CancellationToken cancellationToken)
    {
        if (!await reader.Visible(AlarmEntryReader.Entries(database).Where(item => item.Id == id), visibleSubsystems).AnyAsync(cancellationToken))
        {
            return OperationResult.Missing;
        }

        DateTime timestamp = clock.GetUtcNow().UtcDateTime;
        IQueryable<AlarmEvent> events = database.Set<AlarmEvent>().Where(item => item.Id == id);
        int updated = await events.Where(item => item.AcknowledgedAt == null).ExecuteUpdateAsync(setters => setters
            .SetProperty(item => item.AcknowledgedAt, timestamp)
            .SetProperty(item => item.AcknowledgedBy, username), cancellationToken);

        if (updated > 0)
        {
            await updates.AlarmsChangedAsync();
            // 確認已寫入：即使請求中斷，仍要讓其他操作員停止彈窗與警報聲
            await updates.AlarmEventsAsync(await AlarmPushes.LoadAsync(database, [id], "acknowledged", CancellationToken.None));
        }

        return OperationResult.Applied;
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
        IQueryable<Guid> waiting = reader.Open(filter with { Acknowledged = false }, visibleSubsystems, visitor: false)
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

    /// <summary>
    /// 訪客（<paramref name="open"/> 有值時）看不到帳號、連動規則、其他頁面連結與未開放子系統的觸發來源。
    /// </summary>
    private async Task RedactAsync(List<AlarmEntry> entries, string[]? open, CancellationToken cancellationToken)
    {
        if (open is null)
        {
            return;
        }

        HashSet<Guid> points = await access.PointsInAsync(
            [.. entries.SelectMany(entry => entry.TriggeredPointIds).Distinct()], open, cancellationToken);
        foreach (AlarmEntry entry in entries)
        {
            entry.AcknowledgedBy = null;
            entry.Rule = null;
            entry.PagePath = null;
            entry.Category = entry.SubsystemId ?? entry.Category;
            entry.TriggeredPointIds = [.. entry.TriggeredPointIds.Where(points.Contains)];
            entry.TriggeredSources = [.. entry.TriggeredSources.Where(source => points.Contains(source.PointId))];
        }
    }

    private static void ApplyPageAccess(List<AlarmEntry> entries, string[]? visiblePages)
    {
        HashSet<string>? allowed = visiblePages?.ToHashSet(StringComparer.Ordinal);
        foreach (AlarmEntry entry in entries)
        {
            entry.PagePath = VisiblePagePath(entry.PagePath, allowed);
        }
    }

    /// <summary>圖控頁面路徑僅回給看得到該頁的使用者；其他路徑照原樣回傳。</summary>
    private static string? VisiblePagePath(string? path, HashSet<string>? allowed)
    {
        const string prefix = "/graphics/";
        return allowed is not null && path is not null && path.StartsWith(prefix, StringComparison.OrdinalIgnoreCase)
            && !allowed.Contains(path[prefix.Length..].Split('?', '#', '/')[0])
            ? null
            : path;
    }
}

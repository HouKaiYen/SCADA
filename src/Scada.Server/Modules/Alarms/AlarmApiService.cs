using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Graphics;
using Scada.Server.Modules.Realtime;

namespace Scada.Server.Modules.Alarms;

internal sealed class AlarmApiService(ScadaDbContext database, IConfiguration configuration, TimeProvider clock,
    IRealtimeUpdates updates)
{
    internal sealed record SourceInput(Guid PointId, double ActiveValue);
    internal sealed record RuleInput(string Name, string Category, int Priority, string? PagePath, SourceInput[] Sources);
    private sealed record TriggeredSource(Guid PointId, string PointName, Guid DeviceId, string DeviceName);
    private sealed class AlarmEntry
    {
        public Guid Id { get; init; }
        public Guid RuleId { get; init; }
        public required string Name { get; init; }
        public required string Category { get; init; }
        public int Priority { get; init; }
        public string? PagePath { get; set; }
        public DateTime RaisedAt { get; init; }
        public DateTime? RecoveredAt { get; init; }
        public DateTime? AcknowledgedAt { get; init; }
        public string? AcknowledgedBy { get; init; }
        public bool Incomplete { get; init; }
        public required Guid[] TriggeredPointIds { get; init; }
        public IReadOnlyList<TriggeredSource> TriggeredSources { get; set; } = [];
    }

    public async Task<OperationResult> EventAsync(Guid id, bool canViewCamera, string[]? visiblePages,
        CancellationToken cancellationToken)
    {
        List<AlarmEntry> entries = await AddSourcesAsync(database,
            Entries(database).Where(item => item.Id == id), cancellationToken);
        if (entries.Count == 0)
        {
            return OperationResult.Missing;
        }

        AlarmEntry alarm = entries[0];
        ApplyPageAccess(entries, visiblePages);
        const string prefix = "/events/";
        string? playlistPath = null;
        if (alarm.PagePath is string path && path.StartsWith(prefix, StringComparison.Ordinal)
            && canViewCamera)
        {
            playlistPath = CameraStream.PlaylistPath(path[prefix.Length..], configuration);
        }

        return OperationResult.Completed(new { alarm, playlistPath });
    }

    public async Task<OperationResult> PointCatalogAsync(CancellationToken cancellationToken) =>
        OperationResult.Completed(await (
            from point in database.Set<EquipmentData.Point>().AsNoTracking()
            join device in database.Set<EquipmentData.Device>() on point.DeviceId equals device.Id
            orderby device.Name, point.Name, point.Id
            select new { pointId = point.Id, pointName = point.Name, deviceId = device.Id, deviceName = device.Name })
            .ToListAsync(cancellationToken));

    public async Task<OperationResult> CreateAsync(RuleInput input, CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(input.Name) || input.Name.Length > 160
            || string.IsNullOrWhiteSpace(input.Category) || input.Category.Length > 80 || input.Priority is < 1 or > 5
            || (input.PagePath is string path && (path.Length > 256 || !path.StartsWith('/') || path.StartsWith("//", StringComparison.Ordinal)
                || path.Contains('\\') || path.Any(char.IsControl)))
            || input.Sources is not { Length: >= 1 and <= 500 }
            || input.Sources.Any(source => source is null || !double.IsFinite(source.ActiveValue)))
        {
            return OperationResult.Invalid;
        }
        Guid[] pointIds = input.Sources.Select(source => source.PointId).Distinct().ToArray();
        if (pointIds.Length != input.Sources.Length
            || await database.Set<EquipmentData.Point>().CountAsync(point => pointIds.Contains(point.Id), cancellationToken) != pointIds.Length)
        {
            return OperationResult.Invalid;
        }

        Guid ruleId = Guid.NewGuid();
        database.Add(new AlarmRule(ruleId, input.Name.Trim(), input.Category.Trim(), input.Priority, input.PagePath));
        database.AddRange(input.Sources.Select(source => new AlarmSource(ruleId, source.PointId, source.ActiveValue)));
        await database.SaveChangesAsync(cancellationToken);
        return OperationResult.Created(new { id = ruleId });
    }

    public async Task<OperationResult> LiveAsync(string[]? visiblePages, CancellationToken cancellationToken)
    {
        List<AlarmEntry> entries = await AddSourcesAsync(database, Entries(database).Where(item => item.RecoveredAt == null || item.AcknowledgedAt == null)
            .OrderByDescending(item => item.Priority).ThenBy(item => item.RaisedAt).ThenBy(item => item.Id),
            cancellationToken);
        ApplyPageAccess(entries, visiblePages);
        return OperationResult.Completed(entries);
    }

    public async Task<OperationResult> HistoryAsync(DateTimeOffset? from, DateTimeOffset? to, string? category,
        Guid? pointId, Guid? deviceId, int? priority, int? limit, int? offset, string[]? visiblePages,
        CancellationToken cancellationToken)
    {
        int take = limit ?? 100;
        int skip = offset ?? 0;
        if (take is < 1 or > 1000 || skip < 0 || priority is < 1 or > 5 || from > to)
        {
            return OperationResult.Invalid;
        }
        IQueryable<AlarmEntry> query = Entries(database);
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
        if (pointId.HasValue)
        {
            query = query.Where(item => item.TriggeredPointIds.Contains(pointId.Value));
        }
        if (deviceId.HasValue)
        {
            query = query.Where(item => database.Set<EquipmentData.Point>()
                .Any(point => point.DeviceId == deviceId.Value && item.TriggeredPointIds.Contains(point.Id)));
        }
        if (priority.HasValue)
        {
            query = query.Where(item => item.Priority == priority.Value);
        }

        List<AlarmEntry> entries = await AddSourcesAsync(database,
            query.OrderByDescending(item => item.RaisedAt).ThenByDescending(item => item.Id).Skip(skip).Take(take),
            cancellationToken);
        ApplyPageAccess(entries, visiblePages);
        return OperationResult.Completed(entries);
    }

    private static void ApplyPageAccess(List<AlarmEntry> entries, string[]? visiblePages)
    {
        if (visiblePages is null)
        {
            return;
        }

        const string prefix = "/graphics/";
        HashSet<string> allowed = visiblePages.ToHashSet(StringComparer.Ordinal);
        foreach (AlarmEntry entry in entries)
        {
            if (entry.PagePath is string path && path.StartsWith(prefix, StringComparison.OrdinalIgnoreCase)
                && !allowed.Contains(path[prefix.Length..].Split('?', '#', '/')[0]))
            {
                entry.PagePath = null;
            }
        }
    }

    public async Task<OperationResult> AcknowledgeAsync(Guid id, string username, CancellationToken cancellationToken)
    {
        DateTime timestamp = clock.GetUtcNow().UtcDateTime;
        IQueryable<AlarmEvent> events = database.Set<AlarmEvent>().Where(item => item.Id == id);
        int updated = await events.Where(item => item.AcknowledgedAt == null).ExecuteUpdateAsync(setters => setters
            .SetProperty(item => item.AcknowledgedAt, timestamp)
            .SetProperty(item => item.AcknowledgedBy, username), cancellationToken);

        if (updated > 0)
        {
            await updates.AlarmsChangedAsync();
        }

        return updated > 0 || await events.AnyAsync(cancellationToken) ? OperationResult.Applied : OperationResult.Missing;
    }

    private static IQueryable<AlarmEntry> Entries(ScadaDbContext database) =>
        from occurrence in database.Set<AlarmEvent>().AsNoTracking()
        join rule in database.Set<AlarmRule>() on occurrence.RuleId equals rule.Id
        select new AlarmEntry
        {
            Id = occurrence.Id,
            RuleId = rule.Id,
            Name = rule.Name,
            Category = rule.Category,
            Priority = rule.Priority,
            PagePath = rule.PagePath,
            RaisedAt = occurrence.RaisedAt,
            RecoveredAt = occurrence.RecoveredAt,
            AcknowledgedAt = occurrence.AcknowledgedAt,
            AcknowledgedBy = occurrence.AcknowledgedBy,
            Incomplete = occurrence.Incomplete,
            TriggeredPointIds = occurrence.TriggeredPointIds
        };

    private static async Task<List<AlarmEntry>> AddSourcesAsync(ScadaDbContext database, IQueryable<AlarmEntry> query,
        CancellationToken cancellationToken)
    {
        List<AlarmEntry> entries = await query.ToListAsync(cancellationToken);
        Guid[] ids = entries.SelectMany(entry => entry.TriggeredPointIds).Distinct().ToArray();
        if (ids.Length == 0)
        {
            return entries;
        }

        Dictionary<Guid, TriggeredSource> sources = await (
            from point in database.Set<EquipmentData.Point>()
            join device in database.Set<EquipmentData.Device>() on point.DeviceId equals device.Id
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

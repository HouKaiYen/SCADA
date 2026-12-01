using Microsoft.EntityFrameworkCore;
using Microsoft.AspNetCore.Authorization;
using Scada.Server.Database;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Graphics;

namespace Scada.Server.Modules.Alarms;

internal static class AlarmModule
{
    private sealed record SourceInput(Guid PointId, double ActiveValue);
    private sealed record RuleInput(string Name, string Category, int Priority, string? PagePath, SourceInput[] Sources);
    private sealed record TriggeredSource(Guid PointId, string PointName, Guid DeviceId, string DeviceName);
    private sealed class AlarmEntry
    {
        public Guid Id { get; init; }
        public Guid RuleId { get; init; }
        public required string Name { get; init; }
        public required string Category { get; init; }
        public int Priority { get; init; }
        public string? PagePath { get; init; }
        public DateTime RaisedAt { get; init; }
        public DateTime? RecoveredAt { get; init; }
        public DateTime? AcknowledgedAt { get; init; }
        public string? AcknowledgedBy { get; init; }
        public bool Incomplete { get; init; }
        public required Guid[] TriggeredPointIds { get; init; }
        public IReadOnlyList<TriggeredSource> TriggeredSources { get; set; } = [];
    }

    public static void MapAlarms(this WebApplication app)
    {
        RouteGroupBuilder alarms = app.MapGroup("/api/alarms").RequireAuthorization();
        alarms.MapPost("/rules", CreateAsync).RequireAuthorization(AccountsModule.Import);
        alarms.MapGet("/points", PointCatalogAsync);
        alarms.MapGet("/live", LiveAsync);
        alarms.MapGet("/history", HistoryAsync);
        alarms.MapGet("/{id:guid}/event", EventAsync);
        alarms.MapPost("/{id:guid}/acknowledge", AcknowledgeAsync).RequireAuthorization(AccountsModule.Control);
    }

    private static async Task<IResult> EventAsync(Guid id, ScadaDbContext database, IConfiguration configuration,
        IAuthorizationService authorization, HttpContext context, CancellationToken cancellationToken)
    {
        List<AlarmEntry> entries = await AddSourcesAsync(database,
            Entries(database).Where(item => item.Id == id), cancellationToken);
        if (entries.Count == 0)
        {
            return Results.NotFound();
        }

        AlarmEntry alarm = entries[0];
        const string prefix = "/events/";
        string? playlistPath = null;
        if (alarm.PagePath is string path && path.StartsWith(prefix, StringComparison.Ordinal)
            && (await authorization.AuthorizeAsync(context.User, CameraStream.ViewPolicy)).Succeeded)
        {
            playlistPath = CameraStream.PlaylistPath(path[prefix.Length..], configuration);
        }

        return Results.Ok(new { alarm, playlistPath });
    }

    private static async Task<IResult> PointCatalogAsync(ScadaDbContext database, CancellationToken cancellationToken) =>
        Results.Ok(await (
            from point in database.Set<EquipmentData.Point>().AsNoTracking()
            join device in database.Set<EquipmentData.Device>() on point.DeviceId equals device.Id
            orderby device.Name, point.Name, point.Id
            select new { pointId = point.Id, pointName = point.Name, deviceId = device.Id, deviceName = device.Name })
            .ToListAsync(cancellationToken));

    private static async Task<IResult> CreateAsync(RuleInput input, ScadaDbContext database, CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(input.Name) || input.Name.Length > 160
            || string.IsNullOrWhiteSpace(input.Category) || input.Category.Length > 80 || input.Priority is < 1 or > 5
            || (input.PagePath is string path && (path.Length > 256 || !path.StartsWith('/') || path.StartsWith("//", StringComparison.Ordinal)
                || path.Contains('\\') || path.Any(char.IsControl)))
            || input.Sources is not { Length: >= 1 and <= 500 }
            || input.Sources.Any(source => source is null || !double.IsFinite(source.ActiveValue)))
        {
            return Results.BadRequest();
        }
        Guid[] pointIds = input.Sources.Select(source => source.PointId).Distinct().ToArray();
        if (pointIds.Length != input.Sources.Length
            || await database.Set<EquipmentData.Point>().CountAsync(point => pointIds.Contains(point.Id), cancellationToken) != pointIds.Length)
        {
            return Results.BadRequest();
        }

        Guid ruleId = Guid.NewGuid();
        database.Add(new AlarmRule(ruleId, input.Name.Trim(), input.Category.Trim(), input.Priority, input.PagePath));
        database.AddRange(input.Sources.Select(source => new AlarmSource(ruleId, source.PointId, source.ActiveValue)));
        await database.SaveChangesAsync(cancellationToken);
        return Results.Json(new { id = ruleId }, statusCode: StatusCodes.Status201Created);
    }

    private static async Task<IResult> LiveAsync(ScadaDbContext database, CancellationToken cancellationToken) =>
        Results.Ok(await AddSourcesAsync(database, Entries(database).Where(item => item.RecoveredAt == null || item.AcknowledgedAt == null)
            .OrderByDescending(item => item.Priority).ThenBy(item => item.RaisedAt).ThenBy(item => item.Id),
            cancellationToken));

    private static async Task<IResult> HistoryAsync(DateTimeOffset? from, DateTimeOffset? to, string? category,
        Guid? pointId, Guid? deviceId, int? priority, int? limit, int? offset, ScadaDbContext database,
        CancellationToken cancellationToken)
    {
        int take = limit ?? 100;
        int skip = offset ?? 0;
        if (take is < 1 or > 1000 || skip < 0 || priority is < 1 or > 5 || from > to)
        {
            return Results.BadRequest();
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

        return Results.Ok(await AddSourcesAsync(database,
            query.OrderByDescending(item => item.RaisedAt).ThenByDescending(item => item.Id).Skip(skip).Take(take),
            cancellationToken));
    }

    private static async Task<IResult> AcknowledgeAsync(Guid id, HttpContext context, TimeProvider clock,
        ScadaDbContext database, CancellationToken cancellationToken)
    {
        string username = context.User.Identity!.Name!;
        DateTime timestamp = clock.GetUtcNow().UtcDateTime;
        IQueryable<AlarmEvent> events = database.Set<AlarmEvent>().Where(item => item.Id == id);
        int updated = await events.Where(item => item.AcknowledgedAt == null).ExecuteUpdateAsync(setters => setters
            .SetProperty(item => item.AcknowledgedAt, timestamp)
            .SetProperty(item => item.AcknowledgedBy, username), cancellationToken);

        return updated > 0 || await events.AnyAsync(cancellationToken) ? Results.NoContent() : Results.NotFound();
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

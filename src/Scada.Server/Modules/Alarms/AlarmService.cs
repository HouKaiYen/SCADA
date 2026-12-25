using System.Text.Json.Serialization;
using System.Globalization;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Accounts.Roles;
using Scada.Server.Modules.Cameras;
using Scada.Server.Modules.EquipmentControl.Schedules;
using Scada.Server.Modules.Realtime;
using Scada.Server.Modules.Points;
using Scada.Server.Modules.Site;

namespace Scada.Server.Modules.Alarms;

internal sealed class AlarmService(ScadaDbContext database, IConfiguration configuration, TimeProvider clock,
    IRealtimeUpdates updates, RoleAccess access)
{
    internal sealed record SourceInput(Guid PointId, double ActiveValue);
    internal sealed record RuleInput(string Name, string Category, int Priority, string? PagePath, SourceInput[] Sources,
        string? Icon = null);
    private sealed record TriggeredSource(Guid PointId, string PointName, Guid DeviceId, string DeviceName);
    private sealed class AlarmEntry
    {
        public Guid Id { get; init; }
        public Guid? RuleId { get; init; }
        public required string Name { get; init; }
        public required string Category { get; set; }
        public int Priority { get; init; }
        public string? PagePath { get; set; }
        public DateTime RaisedAt { get; init; }
        public DateTime? RecoveredAt { get; init; }
        public DateTime? AcknowledgedAt { get; init; }
        public string? AcknowledgedBy { get; set; }
        public bool Incomplete { get; init; }
        public required Guid[] TriggeredPointIds { get; set; }
        public IReadOnlyList<TriggeredSource> TriggeredSources { get; set; } = [];
        // 發生當下的快照；遷移前的舊事件可能為空
        public string? AlarmText { get; init; }
        public string? Level { get; init; }
        public string? SubsystemId { get; init; }
        public string? SubsystemName { get; init; }
        public Guid? PageId { get; init; }
        public string? PageName { get; init; }
        public Guid? EquipmentId { get; init; }
        public string? EquipmentName { get; init; }
        public Guid? PointId { get; init; }
        public string? PointName { get; init; }
        public string? StateText { get; init; }
        public double? TriggerValue { get; init; }
        /// <summary>由連動觸發時的規則名稱。</summary>
        [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
        public string? Rule { get; set; }
        /// <summary>跳轉目標，與 <c>AlarmEvent</c> 相同；沒有目標時為 null。</summary>
        public string? Href { get; set; }
    }

    /// <summary>警報查詢條件；等級為「重大、一般、提示」，子系統為子系統代碼。</summary>
    internal sealed record Filter(DateTimeOffset? From = null, DateTimeOffset? To = null, string? Category = null,
        Guid? PointId = null, Guid? DeviceId = null, int? Priority = null, string? Level = null, string? Subsystem = null,
        Guid? PageId = null, Guid? EquipmentId = null)
    {
        internal static readonly string[] Levels = ["重大", "一般", "提示"];

        public bool IsValid => Priority is null or >= 1 and <= 5 && (Level is null || Levels.Contains(Level)) && !(From > To);
    }

    private const int DefaultTake = 100;
    private const int MaxTake = 1000;
    private const int MaxExport = 10000;

    /// <summary>
    /// 只留下可查看子系統的警報；與 <c>AlarmEvent</c> 推送同一規則：有所在頁面者依該子系統的頁面，
    /// 否則依快照的子系統，舊事件依規則分類。<paramref name="subsystems"/> 為 null 代表不受限。
    /// 群組警報另開放給看得到任一成員子系統的帳號；訪客不登入，只看事件所屬的公開子系統。
    /// </summary>
    private IQueryable<AlarmEntry> Visible(IQueryable<AlarmEntry> query, string[]? subsystems, bool visitor = false)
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

    public async Task<OperationResult> EventAsync(Guid id, bool canViewCamera, string[]? visibleSubsystems,
        string[]? visiblePages, bool visitor, CancellationToken cancellationToken)
    {
        List<AlarmEntry> entries = await AddSourcesAsync(database,
            Visible(Entries(database).Where(item => item.Id == id), visibleSubsystems, visitor), cancellationToken);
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

    public async Task<OperationResult> PointCatalogAsync(CancellationToken cancellationToken) =>
        OperationResult.Completed(await (
            from point in database.Set<Point>().AsNoTracking()
            join device in database.Set<Device>() on point.DeviceId equals device.Id
            orderby device.Name, point.Name, point.Id
            select new { pointId = point.Id, pointName = point.Name, deviceId = device.Id, deviceName = device.Name })
            .ToListAsync(cancellationToken));

    public async Task<OperationResult> CreateAsync(RuleInput input, CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(input.Name) || input.Name.Length > 160
            || string.IsNullOrWhiteSpace(input.Category) || input.Category.Length > 80 || input.Priority is < 1 or > 5
            || (input.PagePath is string path && (path.Length > 256 || !path.StartsWith('/') || path.StartsWith("//", StringComparison.Ordinal)
                || path.Contains('\\') || path.Any(char.IsControl)))
            || (input.Icon is not null && !AlarmIcons.Known.Contains(input.Icon))
            || input.Sources is not { Length: >= 1 and <= 500 }
            || input.Sources.Any(source => source is null || !double.IsFinite(source.ActiveValue)))
        {
            return OperationResult.Invalid;
        }
        Guid[] pointIds = input.Sources.Select(source => source.PointId).Distinct().ToArray();
        if (pointIds.Length != input.Sources.Length
            || await database.Set<Point>().CountAsync(point => pointIds.Contains(point.Id), cancellationToken) != pointIds.Length)
        {
            return OperationResult.Invalid;
        }

        Guid ruleId = Guid.NewGuid();
        database.Add(new AlarmRule(ruleId, input.Name.Trim(), input.Category.Trim(), input.Priority, input.PagePath,
            Icon: input.Icon));
        database.AddRange(input.Sources.Select(source => new AlarmSource(ruleId, source.PointId, source.ActiveValue)));
        await database.SaveChangesAsync(cancellationToken);
        return OperationResult.Created(new { id = ruleId });
    }

    public async Task<OperationResult> RuleAsync(Guid id, string[]? visibleSubsystems, string[]? visiblePages,
        CancellationToken cancellationToken)
    {
        AlarmRule? rule = await database.Set<AlarmRule>().AsNoTracking()
            .SingleOrDefaultAsync(item => item.Id == id, cancellationToken);
        return rule is null || visibleSubsystems?.Contains(rule.Category) == false
            ? OperationResult.Missing
            : OperationResult.Completed(new
            {
                id = rule.Id,
                name = rule.Name,
                category = rule.Category,
                priority = rule.Priority,
                pagePath = VisiblePagePath(rule.PagePath, visiblePages?.ToHashSet(StringComparer.Ordinal)),
                icon = rule.Icon,
            });
    }

    public async Task<OperationResult> LiveAsync(Filter filter, string[]? visibleSubsystems, string[]? visiblePages,
        bool visitor, CancellationToken cancellationToken)
    {
        if (!filter.IsValid)
        {
            return OperationResult.Invalid;
        }

        List<AlarmEntry> entries = await AddSourcesAsync(database, Visible(Filtered(Entries(database), filter), visibleSubsystems, visitor)
            .Where(item => item.RecoveredAt == null || item.AcknowledgedAt == null)
            .OrderByDescending(item => item.Priority).ThenBy(item => item.RaisedAt).ThenBy(item => item.Id),
            cancellationToken);
        ApplyPageAccess(entries, visiblePages);
        await RedactAsync(entries, visitor ? visibleSubsystems : null, cancellationToken);
        return OperationResult.Completed(entries);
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

        List<AlarmEntry> entries = await AddSourcesAsync(database,
            Visible(Filtered(Entries(database), filter), visibleSubsystems, visitor)
                .OrderByDescending(item => item.RaisedAt).ThenByDescending(item => item.Id)
                .Skip(skip).Take(take),
            cancellationToken);
        ApplyPageAccess(entries, visiblePages);
        await RedactAsync(entries, visitor ? visibleSubsystems : null, cancellationToken);
        return OperationResult.Completed(entries);
    }

    /// <summary>
    /// 匯出符合條件的警報為 CSV（UTF-8，含 BOM 以便試算表開啟），最多一萬筆，欄位為警報事件的快照內容。
    /// </summary>
    public async Task<OperationResult> ExportAsync(Filter filter, bool active, int? limit, string[]? visibleSubsystems,
        CancellationToken cancellationToken)
    {
        int take = limit ?? MaxExport;
        if (take is < 1 or > MaxExport || !filter.IsValid)
        {
            return OperationResult.Invalid;
        }

        IQueryable<AlarmEntry> query = Visible(Filtered(Entries(database), filter), visibleSubsystems);
        if (active)
        {
            query = query.Where(item => item.RecoveredAt == null || item.AcknowledgedAt == null);
        }

        List<AlarmEntry> entries = await query.OrderByDescending(item => item.RaisedAt).ThenByDescending(item => item.Id)
            .Take(take).ToListAsync(cancellationToken);
        TimeZoneInfo zone = ScheduleDefinitionRules.SiteTimeZone(configuration);
        string[] header = ["發生時間", "等級", "子系統", "頁面", "設備", "點位", "狀態", "觸發值", "警報文字", "恢復時間", "確認時間", "確認人"];
        IEnumerable<string[]> rows = entries.Select(entry => new[]
        {
            Time(entry.RaisedAt), entry.Level ?? "", entry.SubsystemName ?? "", entry.PageName ?? "", entry.EquipmentName ?? "",
            entry.PointName ?? "", entry.StateText ?? "",
            entry.TriggerValue?.ToString("0.######", CultureInfo.InvariantCulture) ?? "", entry.AlarmText ?? entry.Name,
            Time(entry.RecoveredAt), Time(entry.AcknowledgedAt), entry.AcknowledgedBy ?? ""
        });
        return OperationResult.Completed(AlarmCsv.Format(header, rows));

        string Time(DateTime? value) => value is DateTime utc
            ? TimeZoneInfo.ConvertTimeFromUtc(DateTime.SpecifyKind(utc, DateTimeKind.Utc), zone)
                .ToString("yyyy-MM-dd HH:mm:ss", CultureInfo.InvariantCulture) : "";
    }

    private IQueryable<AlarmEntry> Filtered(IQueryable<AlarmEntry> query, Filter filter)
    {
        (DateTimeOffset? from, DateTimeOffset? to, string? category, Guid? pointId, Guid? deviceId, int? priority, string? level,
            string? subsystem, Guid? pageId, Guid? equipmentId) = filter;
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

    public async Task<OperationResult> AcknowledgeAsync(Guid id, string username, string[]? visibleSubsystems,
        CancellationToken cancellationToken)
    {
        if (!await Visible(Entries(database).Where(item => item.Id == id), visibleSubsystems).AnyAsync(cancellationToken))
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

    private static IQueryable<AlarmEntry> Entries(ScadaDbContext database) =>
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

    private static async Task<List<AlarmEntry>> AddSourcesAsync(ScadaDbContext database, IQueryable<AlarmEntry> query,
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

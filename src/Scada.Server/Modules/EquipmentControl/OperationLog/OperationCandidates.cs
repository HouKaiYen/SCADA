using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Audit;
using Scada.Server.Modules.Equipment;
using Scada.Server.Modules.EquipmentControl.ControlGroups;
using Scada.Server.Modules.EquipmentControl.VirtualButtons;
using Scada.Server.Modules.Points;

namespace Scada.Server.Modules.EquipmentControl.OperationLog;

/// <summary>
/// 由新到舊分批取出可能符合篩選的控制紀錄與稽核操作。條件盡量交給資料庫，符合的很少時才不必翻完全部歷史；
/// 取出的可能比需要的多（例如對象已刪除、名稱要組合後才知道），由 <see cref="OperationLogQuery"/> 做最後判斷。
/// </summary>
internal sealed class OperationCandidates
{
    /// <summary>每批筆數由小到大：多數查詢第一批就足夠，符合的很少時以較大的批次減少來回。</summary>
    private const int FirstBatch = 500, LargestBatch = 8000;

    /// <summary>列入操作紀錄的受稽核操作；其他操作屬於「設定變更」。</summary>
    internal static readonly string[] AuditOperations =
    [
        "schedule.publish", "schedule.enable", "schedule.disable", "schedule.delete",
        "control.interlock-publish", "control.interlock-enable", "control.interlock-disable", "control.interlock-delete",
        "control.interlock-pause-all", "control.interlock-resume-all", "alarm.acknowledge",
        "alarm.acknowledge-all"
    ];

    private static readonly string[] AutomaticSources = ["Schedule", "Interlock", "LoadShedding"];

    private readonly IQueryable<EquipmentControlAudit>? commands;
    private readonly IQueryable<AuditEvent>? events;
    private readonly Source<EquipmentControlAudit> commandBatch = new();
    private readonly Source<AuditEvent> eventBatch = new();

    /// <summary>某一來源目前讀到的一批。</summary>
    private sealed class Source<T>
    {
        public int Size { get; set; } = FirstBatch;
        public List<T> Items { get; set; } = [];
        public bool Finished { get; set; }
        /// <summary>還有更舊的資料時，這批最舊的位置。</summary>
        public OperationCursor? End { get; set; }

        public async Task<List<T>> ReadAsync(IQueryable<T> query, Func<T, OperationCursor> position, CancellationToken token)
        {
            Items = await query.Take(Size).ToListAsync(token);
            Finished = Items.Count < Size;
            End = Finished ? null : position(Items[^1]);
            Size = Math.Min(Size * 2, LargestBatch);
            return Items;
        }
    }

    /// <summary>這一輪能確定處理完的位置：某一來源還有更舊的資料時，只能處理到它這批最舊的位置；都讀完時為 null。</summary>
    public OperationCursor? Floor => new[] { commandBatch.End, eventBatch.End }.OfType<OperationCursor>()
        .OrderByDescending(item => item.At).ThenByDescending(item => item.Id.ToString("N")).FirstOrDefault();

    private OperationCandidates(IQueryable<EquipmentControlAudit>? commands, IQueryable<AuditEvent>? events)
    {
        this.commands = commands;
        this.events = events;
    }

    /// <param name="visitor">訪客看到的操作者名稱已遮蔽，文字篩選不能先用原本的名稱比對。</param>
    public static async Task<OperationCandidates> CreateAsync(ScadaDbContext database, OperationFilter filter,
        string[]? visible, bool visitor, CancellationToken token)
    {
        bool onlyAudited = filter.Actions is { } actions && actions.All(AuditOperations.Contains);
        IQueryable<EquipmentControlAudit>? commands = onlyAudited ? null
            : Commands(database, filter, visible, visitor);
        if (commands is not null && !visitor && filter.Text is { } text)
        {
            commands = await NamedAsync(database, commands, text, token);
        }
        // 稽核操作都是手動，沒有所屬設備，結果只有成功與失敗
        bool hasEvents = !visitor && filter.Equipment is null && (filter.Source is null or "manual")
            && (filter.Result is null or "success" or "failed");
        return new OperationCandidates(commands, hasEvents ? Events(database, filter) : null);
    }

    /// <summary>比游標舊的下一批；某一來源已取完時沿用最後一批，不再重查（呼叫端會略過已處理的紀錄）。</summary>
    public async Task<List<EquipmentControlAudit>> CommandsAsync(OperationCursor? cursor, CancellationToken token)
    {
        if (commands is null || commandBatch.Finished)
        {
            return commandBatch.Items;
        }
        DateTimeOffset? at = cursor?.At;
        Guid? id = cursor?.Id;
        return await commandBatch.ReadAsync(commands
            .Where(item => at == null || (item.AcceptedAt <= at && (item.AcceptedAt < at || item.Id < id)))
            .OrderByDescending(item => item.AcceptedAt).ThenByDescending(item => item.Id),
            item => new OperationCursor(item.AcceptedAt, item.Id), token);
    }

    public async Task<List<AuditEvent>> EventsAsync(OperationCursor? cursor, CancellationToken token)
    {
        if (events is null || eventBatch.Finished)
        {
            return eventBatch.Items;
        }
        DateTimeOffset? at = cursor?.At;
        Guid? id = cursor?.Id;
        return await eventBatch.ReadAsync(events
            .Where(item => at == null || (item.OccurredAt <= at && (item.OccurredAt < at || item.Id < id)))
            .OrderByDescending(item => item.OccurredAt).ThenByDescending(item => item.Id),
            item => new OperationCursor(item.OccurredAt, item.Id), token);
    }

    private static IQueryable<EquipmentControlAudit> Commands(ScadaDbContext database, OperationFilter filter,
        string[]? visible, bool visitor)
    {
        IQueryable<EquipmentControlAudit> items = database.Set<EquipmentControlAudit>().AsNoTracking()
            .Where(item => item.Outcome != "pending" && (filter.From == null || item.AcceptedAt >= filter.From)
                && (filter.To == null || item.AcceptedAt < filter.To));
        if (filter.Source is not null)
        {
            string? automatic = AutomaticSources.SingleOrDefault(source => ControlOperationRecords.SourceCode(source) == filter.Source);
            items = automatic is null ? items.Where(item => !AutomaticSources.Contains(item.Source))
                : items.Where(item => item.Source == automatic);
        }
        items = filter.Result switch
        {
            "missed" => items.Where(item => item.Outcome == "skipped" && item.Reason == ControlReasons.Missed),
            "skipped" => items.Where(item => item.Outcome == "skipped" && item.Reason != ControlReasons.Missed),
            "timeout" => items.Where(item => item.Reason == ControlReasons.TimedOut || item.Feedback == "timeout"),
            "success" => items.Where(item => item.Outcome == "written"),
            "failed" => items.Where(item => item.Outcome != "skipped" && item.Outcome != "written"),
            _ => items
        };
        if (filter.Equipment is Guid equipment)
        {
            items = items.Where(item => database.Set<EquipmentPoint>().Where(point => point.EquipmentId == equipment)
                .Select(point => point.PointId).Contains(item.PointId));
        }
        if (filter.Subsystem is { } subsystem)
        {
            IQueryable<Guid> targets = TargetsOf(database, [subsystem]);
            items = items.Where(item => targets.Contains(item.PointId));
        }
        if (visible is not null)
        {
            // 連動規則紀錄的可見範圍依規則內容判斷，這裡先保留；訪客一律不列
            IQueryable<Guid> targets = TargetsOf(database, visible);
            items = items.Where(item => (!visitor && item.TargetKind == "rule") || targets.Contains(item.PointId));
        }
        return items;
    }

    /// <summary>這些子系統的設備點位與虛擬按鍵。</summary>
    private static IQueryable<Guid> TargetsOf(ScadaDbContext database, string[] subsystems) =>
        (from point in database.Set<EquipmentPoint>()
         join item in database.Set<EquipmentItem>() on point.EquipmentId equals item.Id
         where subsystems.Contains(item.SubsystemId)
         select point.PointId)
        .Concat(database.Set<VirtualButton>().Where(button => subsystems.Contains(button.SubsystemId)).Select(button => button.Id));

    /// <summary>操作者或對象名稱含有文字；對象已刪除的顯示名稱由程式組成，先保留。</summary>
    private static async Task<IQueryable<EquipmentControlAudit>> NamedAsync(ScadaDbContext database,
        IQueryable<EquipmentControlAudit> items, string text, CancellationToken token)
    {
        Dictionary<Guid, string> equipment = await (
            from point in database.Set<EquipmentPoint>().AsNoTracking()
            join item in database.Set<EquipmentItem>().AsNoTracking() on point.EquipmentId equals item.Id
            select new { point.PointId, item.Name }).ToDictionaryAsync(row => row.PointId, row => row.Name, token);
        Dictionary<Guid, string> names = await database.Set<Point>().AsNoTracking()
            .Select(point => new { point.Id, point.Name }).ToDictionaryAsync(point => point.Id, point => point.Name, token);
        foreach ((Guid point, string name) in equipment)
        {
            names[point] = $"{name}－{names[point]}";
        }
        foreach (VirtualButton button in await database.Set<VirtualButton>().AsNoTracking().ToListAsync(token))
        {
            names[button.Id] = ControlOperationRecords.ButtonTarget(button.Name);
        }
        foreach (ControlGroup group in await database.Set<ControlGroup>().AsNoTracking().ToListAsync(token))
        {
            names[group.Id] = ControlOperationRecords.GroupTarget(group.Name);
        }

        Guid[] matching = [.. names.Where(target => target.Value.Contains(text, StringComparison.OrdinalIgnoreCase))
            .Select(target => target.Key)];
        string pattern = "%" + text.Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_") + "%";
        return items.Where(item => EF.Functions.ILike(item.SourceName ?? item.Actor, pattern, "\\")
            || matching.Contains(item.PointId)
            || (item.TargetKind == "rule" ? item.SourceName == null
                : !database.Set<Point>().Select(point => point.Id).Contains(item.PointId)
                    && !database.Set<VirtualButton>().Select(button => button.Id).Contains(item.PointId)
                    && !database.Set<ControlGroup>().Select(group => group.Id).Contains(item.PointId)));
    }

    private static IQueryable<AuditEvent> Events(ScadaDbContext database, OperationFilter filter)
    {
        // 只有警報確認帶得出所屬子系統
        string[] operations = [.. AuditOperations.Where(operation => (filter.Actions is null || filter.Actions.Contains(operation))
            && (filter.Subsystem is null || operation is "alarm.acknowledge" or "alarm.acknowledge-all"))];
        IQueryable<AuditEvent> items = database.Set<AuditEvent>().AsNoTracking()
            .Where(item => operations.Contains(item.Operation) && (filter.From == null || item.OccurredAt >= filter.From)
                && (filter.To == null || item.OccurredAt < filter.To));
        return filter.Result switch
        {
            "success" => items.Where(item => item.StatusCode >= 200 && item.StatusCode < 300),
            "failed" => items.Where(item => item.StatusCode < 200 || item.StatusCode >= 300),
            _ => items
        };
    }
}

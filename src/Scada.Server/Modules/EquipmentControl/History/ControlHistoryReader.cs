using Scada.Server.Modules.Acquisition.History;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Equipment;
using Scada.Server.Modules.EquipmentControl.Schedules;
using Scada.Server.Modules.Points;

namespace Scada.Server.Modules.EquipmentControl.History;

/// <summary>覆蓋某筆紀錄的指令。</summary>
internal sealed record ControlOverride(Guid Id, DateTimeOffset At, string Source, string? Actor, string? Name, double Value);

/// <summary>
/// 一筆控制紀錄。Source 為 manual、schedule 或 interlock；Actor 只有手動命令提供；Name 為操作帳號、排程或連動規則名稱。
/// </summary>
internal sealed record ControlRecord(Guid Id, DateTimeOffset At, string Source, string? Actor, string? Name, double Value,
    string Outcome, string? Feedback, string? Reason, Guid? ScheduleId, ControlOverride? OverriddenBy, bool Released);

/// <summary>控制對象目前狀態：控制取點位最新樣本，警報開關取保存值（1 開啟、0 關閉）。</summary>
internal sealed record ControlState(double? Value, DateTimeOffset? At, string Quality);

internal sealed record ControlNext(DateTimeOffset At, double Value, Guid ScheduleId, string Name);

internal sealed record ControlSummary(Guid PointId, string Kind, ControlState? Current, ControlRecord? Last, ControlNext? Next);

/// <summary>由控制稽核與排程推得控制對象的狀態摘要與紀錄；呼叫端負責查看權限。</summary>
internal sealed class ControlHistoryReader(ScadaDbContext database, UpcomingSchedules upcoming)
{
    public const int MaxRecords = 20;

    /// <summary>其中實際存在的點位。</summary>
    public Task<Guid[]> ExistingPointsAsync(Guid[] pointIds, CancellationToken token) =>
        database.Set<Point>().Where(point => pointIds.Contains(point.Id)).Select(point => point.Id).ToArrayAsync(token);

    public Task<bool> PointExistsAsync(Guid pointId, CancellationToken token) =>
        database.Set<Point>().AnyAsync(point => point.Id == pointId, token);

    /// <summary>
    /// 多個對象的摘要，順序與 <paramref name="pointIds"/> 相同；查詢次數固定，不隨對象數增加。
    /// <paramref name="named"/> 有值時（訪客），其他排程與連動的名稱、下一次執行一律不回傳。
    /// </summary>
    public async Task<IReadOnlyList<ControlSummary>> SummariesAsync(Guid[] pointIds, string kind, IReadOnlySet<Guid>? named,
        CancellationToken token)
    {
        string[] kinds = KindsOf(kind);
        // 每個對象與種類各由索引取一筆，不掃過全部紀錄
        List<EquipmentControlAudit> latest = await database.Set<EquipmentControlAudit>().FromSql($"""
            SELECT latest.* FROM unnest({pointIds}) AS target(id) CROSS JOIN unnest({kinds}) AS kind(name) CROSS JOIN LATERAL (
                SELECT * FROM scada_equipment_control_audit AS item
                WHERE item."PointId" = target.id AND item."TargetKind" = kind.name
                ORDER BY item."AcceptedAt" DESC, item."Id" DESC LIMIT 1) AS latest
            """).AsNoTracking().ToListAsync(token);
        EquipmentControlAudit[] rows = [.. latest.GroupBy(item => item.PointId)
            .Select(items => items.OrderByDescending(item => item.AcceptedAt).ThenByDescending(item => item.Id).First())];
        Dictionary<Guid, ControlRecord> last = [];
        foreach ((EquipmentControlAudit row, ControlRecord record) in rows.Zip(await RecordsAsync(rows, named, token)))
        {
            last[row.PointId] = record;
        }

        HashSet<Guid> wanted = [.. pointIds];
        ILookup<Guid, UpcomingRun> next = (await upcoming.ReadAsync(target => wanted.Contains(target.PointId) && target.Kind == kind, token))
            .Where(run => named?.Contains(run.ScheduleId) != false).ToLookup(run => run.PointId);
        Dictionary<Guid, ControlState> states = await StatesAsync(pointIds, kind, token);
        return [.. pointIds.Select(id => new ControlSummary(id, kind, states.GetValueOrDefault(id), last.GetValueOrDefault(id),
            next[id].MinBy(run => run.At) is { } run ? new(run.At, run.Value, run.ScheduleId, run.Name) : null))];
    }

    /// <summary>依受理時間由新到舊，最多 take 筆；from 含、to 不含。</summary>
    public async Task<IReadOnlyList<ControlRecord>> HistoryAsync(Guid pointId, string kind, DateTimeOffset? from,
        DateTimeOffset? to, int take, IReadOnlySet<Guid>? named, CancellationToken token)
    {
        DateTimeOffset? since = from?.ToUniversalTime(), until = to?.ToUniversalTime();
        string[] kinds = KindsOf(kind);
        List<EquipmentControlAudit> rows = await database.Set<EquipmentControlAudit>().AsNoTracking()
            .Where(item => item.PointId == pointId && kinds.Contains(item.TargetKind)
                && (since == null || item.AcceptedAt >= since) && (until == null || item.AcceptedAt < until))
            .OrderByDescending(item => item.AcceptedAt).ThenByDescending(item => item.Id).Take(take).ToListAsync(token);
        return await RecordsAsync(rows, named, token);
    }

    /// <summary>交還設備自動控制併入設備控制的紀錄。</summary>
    private static string[] KindsOf(string kind) =>
        kind == ScheduleDefinitionRules.ControlKind ? [kind, EquipmentControlService.ReleaseKind] : [kind];

    private async Task<IReadOnlyList<ControlRecord>> RecordsAsync(IReadOnlyList<EquipmentControlAudit> rows,
        IReadOnlySet<Guid>? named, CancellationToken token)
    {
        Guid[] overriders = [.. rows.Select(item => item.OverriddenById).OfType<Guid>().Distinct()];
        Dictionary<Guid, EquipmentControlAudit> byId = await database.Set<EquipmentControlAudit>().AsNoTracking()
            .Where(item => overriders.Contains(item.Id)).ToDictionaryAsync(item => item.Id, token);
        return [.. rows.Select(item => new ControlRecord(item.Id, item.AcceptedAt, Source(item), Actor(item), Name(item, named),
            item.Value, item.Outcome, item.Feedback, item.Reason, Shown(item.ScheduleId, named),
            item.OverriddenById is Guid id && byId.GetValueOrDefault(id) is { } by
                ? new(by.Id, by.AcceptedAt, Source(by), Actor(by), Name(by, named), by.Value)
                : null, item.TargetKind == EquipmentControlService.ReleaseKind))];
    }

    /// <summary>沒有讀值的點位、沒有警報開關的點位不在結果內。</summary>
    private async Task<Dictionary<Guid, ControlState>> StatesAsync(Guid[] pointIds, string kind, CancellationToken token)
    {
        if (kind == ScheduleDefinitionRules.ControlKind)
        {
            return (await LatestSamples.Of(database, pointIds).AsNoTracking().ToListAsync(token)).ToDictionary(sample => sample.PointId,
                sample => new ControlState(sample.Value,
                    new DateTimeOffset(DateTime.SpecifyKind(sample.SampledAt, DateTimeKind.Utc)), sample.Quality));
        }

        Guid[] switchable = await database.Set<PointAlarm>()
            .Where(item => pointIds.Contains(item.PointId) && item.Enabled && item.ArmingSwitch)
            .Select(item => item.PointId).Distinct().ToArrayAsync(token);
        Dictionary<Guid, PointArming> saved = await database.Set<PointArming>().AsNoTracking()
            .Where(item => switchable.Contains(item.PointId)).ToDictionaryAsync(item => item.PointId, token);
        // 從未切換時開啟
        return switchable.ToDictionary(id => id, id => saved.GetValueOrDefault(id) is { } item
            ? new ControlState(item.Armed ? 1 : 0, item.UpdatedAt, "good")
            : new ControlState(1, null, "good"));
    }

    private static string Source(EquipmentControlAudit item) => item.Source.ToLowerInvariant();

    private static bool IsManual(EquipmentControlAudit item) => item.Source == nameof(EquipmentCommandSource.Manual);

    private static string? Actor(EquipmentControlAudit item) => IsManual(item) ? item.Actor : null;

    private static Guid? Shown(Guid? scheduleId, IReadOnlySet<Guid>? named) =>
        scheduleId is Guid id && named?.Contains(id) == false ? null : scheduleId;

    private static string? Name(EquipmentControlAudit item, IReadOnlySet<Guid>? named)
    {
        if (named is null)
        {
            return item.SourceName ?? Actor(item);
        }
        return IsManual(item) ? item.Actor
            : item.ScheduleId is Guid id && named.Contains(id) ? item.SourceName : null;
    }
}

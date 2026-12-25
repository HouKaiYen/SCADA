using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Acquisition;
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

    public Task<bool> PointExistsAsync(Guid pointId, CancellationToken token) =>
        database.Set<Point>().AnyAsync(point => point.Id == pointId, token);

    /// <summary><paramref name="named"/> 有值時（訪客），其他排程與連動的名稱、下一次執行一律不回傳。</summary>
    public async Task<ControlSummary> SummaryAsync(Guid pointId, string kind, IReadOnlySet<Guid>? named, CancellationToken token)
    {
        IReadOnlyList<ControlRecord> last = await HistoryAsync(pointId, kind, null, null, 1, named, token);
        UpcomingRun? next = (await upcoming.ReadAsync(target => target.PointId == pointId && target.Kind == kind, token))
            .Where(run => named?.Contains(run.ScheduleId) != false).MinBy(run => run.At);
        return new(pointId, kind, await StateAsync(pointId, kind, token), last.Count == 0 ? null : last[0],
            next is null ? null : new(next.At, next.Value, next.ScheduleId, next.Name));
    }

    /// <summary>依受理時間由新到舊，最多 take 筆；from 含、to 不含。</summary>
    public async Task<IReadOnlyList<ControlRecord>> HistoryAsync(Guid pointId, string kind, DateTimeOffset? from,
        DateTimeOffset? to, int take, IReadOnlySet<Guid>? named, CancellationToken token)
    {
        DateTimeOffset? since = from?.ToUniversalTime(), until = to?.ToUniversalTime();
        List<EquipmentControlAudit> rows = await database.Set<EquipmentControlAudit>().AsNoTracking()
            .Where(item => item.PointId == pointId
                // 交還設備自動控制併入設備控制的紀錄
                && (item.TargetKind == kind || (kind == ScheduleDefinitionRules.ControlKind
                    && item.TargetKind == EquipmentControlService.ReleaseKind))
                && (since == null || item.AcceptedAt >= since) && (until == null || item.AcceptedAt < until))
            .OrderByDescending(item => item.AcceptedAt).ThenByDescending(item => item.Id).Take(take).ToListAsync(token);
        Guid[] overriders = [.. rows.Select(item => item.OverriddenById).OfType<Guid>().Distinct()];
        Dictionary<Guid, EquipmentControlAudit> byId = await database.Set<EquipmentControlAudit>().AsNoTracking()
            .Where(item => overriders.Contains(item.Id)).ToDictionaryAsync(item => item.Id, token);
        return [.. rows.Select(item => new ControlRecord(item.Id, item.AcceptedAt, Source(item), Actor(item), Name(item, named),
            item.Value, item.Outcome, item.Feedback, item.Reason, Shown(item.ScheduleId, named),
            item.OverriddenById is Guid id && byId.GetValueOrDefault(id) is { } by
                ? new(by.Id, by.AcceptedAt, Source(by), Actor(by), Name(by, named), by.Value)
                : null, item.TargetKind == EquipmentControlService.ReleaseKind))];
    }

    private async Task<ControlState?> StateAsync(Guid pointId, string kind, CancellationToken token)
    {
        if (kind == ScheduleDefinitionRules.ControlKind)
        {
            PointSample? sample = await database.Set<PointSample>().AsNoTracking().Where(item => item.PointId == pointId)
                .OrderByDescending(item => item.SampledAt).FirstOrDefaultAsync(token);
            return sample is null ? null
                : new(sample.Value, new DateTimeOffset(DateTime.SpecifyKind(sample.SampledAt, DateTimeKind.Utc)), sample.Quality);
        }

        if (!await database.Set<PointAlarm>().AnyAsync(item => item.PointId == pointId && item.Enabled && item.ArmingSwitch, token))
        {
            return null;
        }

        // 從未切換時開啟
        PointArming? saved = await database.Set<PointArming>().AsNoTracking()
            .SingleOrDefaultAsync(item => item.PointId == pointId, token);
        return new(saved?.Armed ?? true ? 1 : 0, saved?.UpdatedAt, "good");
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

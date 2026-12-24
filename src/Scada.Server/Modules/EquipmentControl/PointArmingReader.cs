using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Equipment;
using Scada.Server.Modules.EquipmentControl.Schedules;

namespace Scada.Server.Modules.EquipmentControl;

/// <summary>警報開關下一次排程變更。</summary>
internal sealed record ArmingChange(bool Armed, DateTimeOffset At);

/// <summary>一個警報開關的目前狀態；從未切換時開啟，來源與時間為 null。不含操作帳號。</summary>
internal sealed record ArmingState(Guid PointId, bool Armed, string? Source, DateTimeOffset? ChangedAt, ArmingChange? Next);

/// <summary>讀取提供警報開關的點位狀態與下次排程；呼叫端負責查看權限。</summary>
internal sealed class PointArmingReader(ScadaDbContext database, IConfiguration configuration, TimeProvider clock)
{
    public async Task<IReadOnlyList<ArmingState>> ReadAsync(IReadOnlyCollection<Guid> equipmentIds, CancellationToken token)
    {
        Guid[] points = await (
            from setting in database.Set<EquipmentPoint>().AsNoTracking()
            join alarm in database.Set<PointAlarm>().AsNoTracking() on setting.PointId equals alarm.PointId
            where equipmentIds.Contains(setting.EquipmentId) && alarm.Enabled && alarm.ArmingSwitch
            select setting.PointId).ToArrayAsync(token);
        if (points.Length == 0)
        {
            return [];
        }

        Dictionary<Guid, PointArming> saved = await database.Set<PointArming>().AsNoTracking()
            .Where(item => points.Contains(item.PointId)).ToDictionaryAsync(item => item.PointId, token);
        Dictionary<Guid, ArmingChange> next = await UpcomingAsync([.. points], token);
        return [.. points.Select(point =>
        {
            PointArming? state = saved.GetValueOrDefault(point);
            return new ArmingState(point, state?.Armed ?? true, state?.Source, state?.UpdatedAt, next.GetValueOrDefault(point));
        })];
    }

    /// <summary>各點位在已發布且啟用的排程中最近的一次開關動作；與排程執行相同，任一對象無效的排程整筆不算。</summary>
    private async Task<Dictionary<Guid, ArmingChange>> UpcomingAsync(HashSet<Guid> points, CancellationToken token)
    {
        DateTimeOffset now = clock.GetUtcNow();
        Dictionary<Guid, ArmingChange> next = [];
        List<ManagedSchedule> schedules = await database.Set<ManagedSchedule>().AsNoTracking()
            .Where(item => item.Enabled && item.Published != null).ToListAsync(token);
        foreach (ManagedSchedule row in schedules)
        {
            ScheduleService.Definition definition = ScheduleService.Read(row.Published)!;
            if (!definition.Targets.Any(target => points.Contains(target.PointId)
                    && target.Action is ScheduleService.ArmAction or ScheduleService.DisarmAction)
                || await ScheduleService.ResolveAsync(database, configuration, definition, token) is not { } targets)
            {
                continue;
            }

            DateTimeOffset from = row.EffectiveAt > now ? row.EffectiveAt.Value : now;
            foreach (EquipmentSchedule schedule in targets.Select(item => item.Schedule)
                .Where(item => item.Kind == EquipmentControlKind.Arming && points.Contains(item.PointId)))
            {
                if (schedule.GetUpcoming(from) is DateTimeOffset at
                    && (!next.TryGetValue(schedule.PointId, out ArmingChange? current) || at < current.At))
                {
                    next[schedule.PointId] = new ArmingChange(schedule.Value == 1, at);
                }
            }
        }

        return next;
    }
}

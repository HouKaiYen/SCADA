using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Equipment;
using Scada.Server.Modules.EquipmentControl.Schedules;

namespace Scada.Server.Modules.EquipmentControl.Arming;

/// <summary>警報開關下一次排程變更。</summary>
internal sealed record ArmingChange(bool Armed, DateTimeOffset At);

/// <summary>一個警報開關的目前狀態；從未切換時開啟，來源與時間為 null。不含操作帳號。</summary>
internal sealed record ArmingState(Guid PointId, bool Armed, string? Source, DateTimeOffset? ChangedAt, ArmingChange? Next);

/// <summary>讀取提供警報開關的點位狀態與下次排程；呼叫端負責查看權限。</summary>
internal sealed class PointArmingReader(ScadaDbContext database, UpcomingSchedules upcoming)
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

    /// <summary>各點位在已發布且啟用的排程中最近的一次開關動作。</summary>
    private async Task<Dictionary<Guid, ArmingChange>> UpcomingAsync(HashSet<Guid> points, CancellationToken token) =>
        (await upcoming.ReadAsync(target => target.Kind == ScheduleDefinitionRules.ArmingKind && points.Contains(target.PointId),
            token))
        .GroupBy(run => run.PointId)
        .ToDictionary(group => group.Key, group =>
        {
            UpcomingRun first = group.MinBy(run => run.At)!;
            return new ArmingChange(first.Value == 1, first.At);
        });
}

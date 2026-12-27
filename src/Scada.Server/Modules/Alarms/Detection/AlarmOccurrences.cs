using Scada.Server.Modules.Alarms.LiveAlarms;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Realtime;

namespace Scada.Server.Modules.Alarms.Detection;

/// <summary>
/// 沒有來源點位的警報（連動、需量卸載階段）寫入事件的共同步驟：同一規則同時只有一筆發生中的事件，
/// 寫入資料庫後才推送。
/// </summary>
internal sealed class AlarmOccurrences(ScadaDbContext database, IRealtimeUpdates updates, TimeProvider clock)
{
    public Task<bool> IsActiveAsync(Guid ruleId, CancellationToken token) =>
        database.Set<AlarmEvent>().AnyAsync(item => item.RuleId == ruleId && item.RecoveredAt == null, token);

    /// <summary>規則不存在時新增、已存在時更新成目前內容，並寫入這次發生的事件。</summary>
    public async Task RaiseAsync(AlarmRule rule, AlarmEvent occurrence, CancellationToken token)
    {
        AlarmRule? existing = await database.Set<AlarmRule>().FindAsync([rule.Id], token);
        if (existing is null)
        {
            database.Add(rule);
        }
        else
        {
            database.Entry(existing).CurrentValues.SetValues(rule);
        }

        database.Add(occurrence);
        await database.SaveChangesAsync(token);
        await PublishAsync([occurrence.Id], "raised", token);
    }

    /// <summary>讓範圍內仍發生中的事件復歸。</summary>
    public async Task RecoverAsync(IQueryable<AlarmEvent> occurrences, CancellationToken token)
    {
        List<AlarmEvent> active = await occurrences.Where(item => item.RecoveredAt == null).ToListAsync(token);
        if (active.Count == 0)
        {
            return;
        }

        DateTime now = clock.GetUtcNow().UtcDateTime;
        foreach (AlarmEvent item in active)
        {
            item.RecoveredAt = RecoveryTime(now, item.RaisedAt);
        }

        await database.SaveChangesAsync(token);
        await PublishAsync([.. active.Select(item => item.Id)], "recovered", token);
    }

    /// <summary>系統時間往回調整時，復歸時間仍不早於發生時間。</summary>
    public static DateTime RecoveryTime(DateTime now, DateTime raisedAt) => now < raisedAt ? raisedAt : now;

    private async Task PublishAsync(Guid[] ids, string change, CancellationToken token)
    {
        await updates.AlarmsChangedAsync();
        await updates.AlarmEventsAsync(await AlarmPushes.LoadAsync(database, ids, change, token));
    }
}

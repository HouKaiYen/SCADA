using Scada.Server.Modules.Alarms.LiveAlarms;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Realtime;

namespace Scada.Server.Modules.Alarms;

/// <summary>
/// 移除警報規則：發生中的事件先記錄復歸，來源隨規則刪除，事件保留並清空規則關聯。
/// 在呼叫端的交易內移除，交易提交後再呼叫 <see cref="PublishAsync"/> 通知畫面。
/// </summary>
internal sealed class AlarmRuleRemoval(ScadaDbContext database, IRealtimeUpdates updates, TimeProvider clock)
{
    private readonly List<Guid> recovered = [];

    public async Task RemoveAsync(Guid[] ruleIds, CancellationToken token)
    {
        if (ruleIds.Length == 0)
        {
            return;
        }

        // 先鎖住規則列：背景判斷在提交前無法再為它新增事件，避免留下沒有規則又永遠發生中的事件
        await database.Set<AlarmRule>()
            .FromSql($"SELECT * FROM scada_alarm_rules WHERE id = ANY({ruleIds}) FOR UPDATE").AsNoTracking()
            .ToListAsync(token);
        Guid[] active = await database.Set<AlarmEvent>()
            .Where(item => item.RuleId != null && ruleIds.Contains(item.RuleId.Value) && item.RecoveredAt == null)
            .Select(item => item.Id).ToArrayAsync(token);
        DateTime now = clock.GetUtcNow().UtcDateTime;
        await database.Set<AlarmEvent>().Where(item => active.Contains(item.Id)).ExecuteUpdateAsync(setters => setters
            .SetProperty(item => item.RecoveredAt, item => now < item.RaisedAt ? item.RaisedAt : now), token);
        await database.Set<AlarmRule>().Where(rule => ruleIds.Contains(rule.Id)).ExecuteDeleteAsync(token);
        recovered.AddRange(active);
    }

    public async Task PublishAsync()
    {
        if (recovered.Count == 0)
        {
            return;
        }

        // 變更已寫入：即使請求中斷，仍要讓操作員停止彈窗與警報聲
        await updates.AlarmsChangedAsync();
        await updates.AlarmEventsAsync(
            await AlarmPushes.LoadAsync(database, recovered, "recovered", CancellationToken.None));
        recovered.Clear();
    }
}

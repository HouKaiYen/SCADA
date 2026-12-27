using Scada.Server.Modules.Energy.DemandShedding;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Realtime;
using Scada.Server.Modules.Site;

namespace Scada.Server.Modules.Alarms.Detection;

/// <summary>
/// 需量卸載的階段警報與一般警報走同一套事件、確認與推送；每個階段對應一條沒有來源點位的警報規則，
/// 因此不由警報背景工作判斷。
/// </summary>
internal sealed class DemandStageAlarms(ScadaDbContext database, IRealtimeUpdates updates, TimeProvider clock)
    : IStageAlarms
{
    private const string Subsystem = "energy";

    public async Task RaiseAsync(int stage, string level, string text, CancellationToken token)
    {
        Guid ruleId = RuleId(stage);
        if (await database.Set<AlarmEvent>().AnyAsync(item => item.RuleId == ruleId && item.RecoveredAt == null, token))
        {
            return;
        }

        int priority = level switch { "重大" => 1, "一般" => 3, _ => 5 };
        AlarmRule rule = new(ruleId, text, Subsystem, priority, null);
        AlarmRule? existing = await database.Set<AlarmRule>().FindAsync([ruleId], token);
        if (existing is null)
        {
            database.Add(rule);
        }
        else
        {
            database.Entry(existing).CurrentValues.SetValues(rule);
        }

        AlarmEvent occurrence = new()
        {
            Id = Guid.NewGuid(),
            RuleId = ruleId,
            RuleName = text,
            RuleCategory = Subsystem,
            RaisedAt = clock.GetUtcNow().UtcDateTime,
            AlarmText = text,
            Priority = priority,
            Level = level,
            SubsystemId = Subsystem,
            SubsystemName = SiteConfigurationService.SubsystemNameOf(Subsystem)
        };
        database.Add(occurrence);
        await database.SaveChangesAsync(token);
        await PublishAsync(occurrence.Id, "raised", token);
    }

    public async Task RecoverAsync(int stage, CancellationToken token)
    {
        Guid ruleId = RuleId(stage);
        AlarmEvent? active = await database.Set<AlarmEvent>()
            .SingleOrDefaultAsync(item => item.RuleId == ruleId && item.RecoveredAt == null, token);
        if (active is null)
        {
            return;
        }

        DateTime now = clock.GetUtcNow().UtcDateTime;
        active.RecoveredAt = now < active.RaisedAt ? active.RaisedAt : now;
        await database.SaveChangesAsync(token);
        await PublishAsync(active.Id, "recovered", token);
    }

    /// <summary>各階段固定的警報規則識別碼。</summary>
    private static Guid RuleId(int stage) => new($"de3a9d10-5bed-4d1a-9c1e-00000000000{stage}");

    private async Task PublishAsync(Guid id, string change, CancellationToken token)
    {
        await updates.AlarmsChangedAsync();
        await updates.AlarmEventsAsync(await AlarmPushes.LoadAsync(database, [id], change, token));
    }
}

using Scada.Server.Modules.Points;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Site;

namespace Scada.Server.Modules.Alarms.Detection;

/// <summary>
/// 需量卸載的階段警報與一般警報走同一套事件、確認與推送；每個階段對應一條沒有來源點位的警報規則，
/// 因此不由警報背景工作判斷。
/// </summary>
internal sealed class DemandStageAlarms(ScadaDbContext database, AlarmOccurrences occurrences, TimeProvider clock)
    : IStageAlarms
{
    private const string Subsystem = "energy";

    public async Task RaiseAsync(int stage, string level, string text, CancellationToken token)
    {
        Guid ruleId = RuleId(stage);
        if (await occurrences.IsActiveAsync(ruleId, token))
        {
            return;
        }

        int priority = AlarmLevels.PriorityOf(level);
        AlarmRule rule = new(ruleId, text, Subsystem, priority, null);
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
            SubsystemName = SubsystemCatalog.NameOf(Subsystem)
        };
        await occurrences.RaiseAsync(rule, occurrence, token);
    }

    public Task RecoverAsync(int stage, CancellationToken token)
    {
        Guid ruleId = RuleId(stage);
        return occurrences.RecoverAsync(database.Set<AlarmEvent>().Where(item => item.RuleId == ruleId), token);
    }

    /// <summary>各階段固定的警報規則識別碼。</summary>
    private static Guid RuleId(int stage) => new($"de3a9d10-5bed-4d1a-9c1e-00000000000{stage}");
}

using Scada.Server.Modules.Alarms;
using Scada.Server.Modules.EquipmentControl.Interlocks.Rules;
using System.Security.Cryptography;
using System.Text;

namespace Scada.Server.Modules.EquipmentControl.Interlocks;

/// <summary>連動規則警報的識別碼與內容。</summary>
internal static class InterlockAlarmRules
{
    /// <summary>暫停警報的識別鍵；含空白以免與節點識別碼相同。</summary>
    internal const string PausedKey = "paused by oscillation";

    internal static AutomationAlarm Alarm(EquipmentInterlockRule rule, RuleGraph graph, string nodeId, string level, string text)
    {
        RuleNodeConfig[] configs = [.. graph.Nodes.Select(node => node.Config)];
        return new(AlarmRuleId(rule.Id, nodeId), rule.Id, rule.Name, level, text,
            RuleSnapshot.Ids(configs.OfType<ActionNode>().Select(node => node.PointId)
                .Concat(configs.OfType<PointNode>().Select(node => node.PointId))
                .Concat(configs.OfType<AlarmNode>().Where(node => node.Source == "point").Select(node => node.Id))),
            RuleSnapshot.Ids(configs.OfType<AlarmNode>().Where(node => node.Source == "group").Select(node => node.Id)));
    }

    internal static Guid AlarmRuleId(Guid ruleId, string nodeId) =>
        new(SHA256.HashData(Encoding.UTF8.GetBytes($"{ruleId:N}/{nodeId}")).AsSpan(0, 16));
}

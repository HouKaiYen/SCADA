using System.Collections.Concurrent;
using Scada.Server.Modules.EquipmentControl.Interlocks;

namespace Scada.Server.Tests.EquipmentControl.Interlocks;

/// <summary>在記憶體保留發生中的連動警報與內容。</summary>
internal sealed class ActiveAutomationAlarms : IAutomationAlarms
{
    public ConcurrentDictionary<Guid, string> Active { get; } = [];

    public Task RemoveRulesAsync(Guid automationRuleId, CancellationToken token) => Task.CompletedTask;

    public Task PublishRemovedAsync() => Task.CompletedTask;

    public Task RaiseAsync(AutomationAlarm alarm, CancellationToken token)
    {
        Active.TryAdd(alarm.AlarmRuleId, alarm.Text);
        return Task.CompletedTask;
    }

    public Task RecoverAsync(Guid alarmRuleId, CancellationToken token)
    {
        Active.TryRemove(alarmRuleId, out _);
        return Task.CompletedTask;
    }

    public Task RecoverExceptAsync(IReadOnlyCollection<Guid> alarmRuleIds, CancellationToken token)
    {
        foreach (Guid id in Active.Keys.Except(alarmRuleIds))
        {
            Active.TryRemove(id, out _);
        }

        return Task.CompletedTask;
    }
}

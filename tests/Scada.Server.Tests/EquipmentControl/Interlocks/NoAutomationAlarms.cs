using Scada.Server.Modules.EquipmentControl.Interlocks;

namespace Scada.Server.Tests.EquipmentControl.Interlocks;

/// <summary>不產生任何警報。</summary>
internal sealed class NoAutomationAlarms : IAutomationAlarms
{
    public Task RemoveRulesAsync(Guid automationRuleId, CancellationToken token) => Task.CompletedTask;
    public Task PublishRemovedAsync() => Task.CompletedTask;
    public Task RaiseAsync(AutomationAlarm alarm, CancellationToken token) => Task.CompletedTask;
    public Task RecoverAsync(Guid alarmRuleId, CancellationToken token) => Task.CompletedTask;
    public Task RecoverExceptAsync(IReadOnlyCollection<Guid> alarmRuleIds, CancellationToken token) => Task.CompletedTask;
}

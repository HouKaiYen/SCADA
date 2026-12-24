namespace Scada.Server.Modules.EquipmentControl.Interlocks;

/// <summary>連動「警報／紀錄」動作要產生的警報。</summary>
/// <param name="AlarmRuleId">由規則與節點推得的固定識別碼；同一節點同時只有一則發生中。</param>
/// <param name="PointIds">規則引用的點位（控制對象在前），用來決定警報所屬的設備與子系統。</param>
/// <param name="AlarmGroupIds">規則引用的警報群組；沒有設備時沿用其分類。</param>
internal sealed record AutomationAlarm(Guid AlarmRuleId, Guid AutomationRuleId, string RuleName, string Level, string Text,
    Guid[] PointIds, Guid[] AlarmGroupIds);

internal interface IAutomationAlarms
{
    /// <summary>產生警報；該節點已有發生中的警報時不重複產生。</summary>
    Task RaiseAsync(AutomationAlarm alarm, CancellationToken token);

    Task RecoverAsync(Guid alarmRuleId, CancellationToken token);

    /// <summary>恢復不在清單內的連動警報（規則停用、刪除或改版後不再產生）。</summary>
    Task RecoverExceptAsync(IReadOnlyCollection<Guid> alarmRuleIds, CancellationToken token);
}

namespace Scada.Server.Modules.Alarms;

/// <summary>
/// 警報事件：每次發生一筆。快照欄位在事件產生當下一次寫入，之後改名或改設定不改變；
/// 快照欄位為空表示當時無法判斷（遷移前的舊事件）或不適用（例如群組警報沒有單一設備與點位）。
/// </summary>
internal sealed class AlarmEvent
{
    public Guid Id { get; init; }
    /// <summary>規則移除後為 null；名稱、類別與連結畫面另存於事件。</summary>
    public Guid? RuleId { get; init; }
    public required string RuleName { get; init; }
    public required string RuleCategory { get; init; }
    public string? RulePagePath { get; init; }
    public DateTime RaisedAt { get; init; }
    public DateTime? RecoveredAt { get; set; }
    public DateTime? AcknowledgedAt { get; set; }
    public string? AcknowledgedBy { get; set; }
    public bool Incomplete { get; set; }
    public Guid[] TriggeredPointIds { get; set; } = [];

    public string? AlarmText { get; init; }
    public int? Priority { get; init; }
    public string? Level { get; init; }
    public string? SubsystemId { get; init; }
    public string? SubsystemName { get; init; }
    public Guid? PageId { get; init; }
    public string? PageName { get; init; }
    public Guid? EquipmentId { get; init; }
    public string? EquipmentName { get; init; }
    public Guid? PointId { get; init; }
    public string? PointName { get; init; }
    public string? StateText { get; init; }
    public double? TriggerValue { get; init; }
    /// <summary>由連動觸發時的規則名稱。</summary>
    public string? AutomationRule { get; init; }
}

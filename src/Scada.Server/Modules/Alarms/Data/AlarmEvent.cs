namespace Scada.Server.Modules.Alarms;

internal sealed class AlarmEvent
{
    public Guid Id { get; init; }
    public Guid RuleId { get; init; }
    public DateTime RaisedAt { get; init; }
    public DateTime? RecoveredAt { get; set; }
    public DateTime? AcknowledgedAt { get; set; }
    public string? AcknowledgedBy { get; set; }
    public bool Incomplete { get; set; }
    public Guid[] TriggeredPointIds { get; set; } = [];
}

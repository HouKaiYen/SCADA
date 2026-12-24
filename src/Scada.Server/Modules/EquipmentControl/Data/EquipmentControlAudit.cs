namespace Scada.Server.Modules.EquipmentControl;

internal sealed record EquipmentControlAudit(
    Guid Id, Guid PointId, string Actor, string Source, double Value, DateTimeOffset AcceptedAt)
{
    /// <summary>對象種類：control 為設備控制，arming 為點位警報開關。</summary>
    public string TargetKind { get; init; } = "control";
    public DateTimeOffset? ExecutedAt { get; set; }
    public string Outcome { get; set; } = "pending";
    public string? Feedback { get; set; }
    public double? ObservedValue { get; set; }
}

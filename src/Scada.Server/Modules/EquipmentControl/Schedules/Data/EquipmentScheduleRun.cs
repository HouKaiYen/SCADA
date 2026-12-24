namespace Scada.Server.Modules.EquipmentControl.Schedules;

/// <summary>一次執行：Kind 為 control 或 arming，同一點位可同時是兩種對象。</summary>
internal sealed record EquipmentScheduleRun(Guid ScheduleId, Guid PointId, string Kind, DateTimeOffset ScheduledAt)
{
    public string Outcome { get; set; } = "submitted";
    public Guid? CommandId { get; set; }
}

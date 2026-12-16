namespace Scada.Server.Modules.EquipmentControl.Schedules;

internal sealed record EquipmentScheduleRun(string ScheduleId, DateTimeOffset ScheduledAt)
{
    public string Outcome { get; set; } = "submitted";
    public Guid? CommandId { get; set; }
}

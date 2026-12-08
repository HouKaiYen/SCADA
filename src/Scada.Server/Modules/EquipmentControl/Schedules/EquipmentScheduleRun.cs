using Microsoft.EntityFrameworkCore;

namespace Scada.Server.Modules.EquipmentControl.Schedules;

internal sealed record EquipmentScheduleRun(string ScheduleId, DateTimeOffset ScheduledAt)
{
    public string Outcome { get; set; } = "submitted";
    public Guid? CommandId { get; set; }

    public static void Configure(ModelBuilder model) =>
        model.Entity<EquipmentScheduleRun>(runs =>
        {
            runs.ToTable("scada_equipment_schedule_runs");
            runs.HasKey(run => new { run.ScheduleId, run.ScheduledAt });
        });
}

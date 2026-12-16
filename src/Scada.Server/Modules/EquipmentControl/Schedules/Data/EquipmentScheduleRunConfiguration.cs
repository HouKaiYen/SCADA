using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Scada.Server.Modules.EquipmentControl.Schedules;

internal sealed class EquipmentScheduleRunConfiguration : IEntityTypeConfiguration<EquipmentScheduleRun>
{
    public void Configure(EntityTypeBuilder<EquipmentScheduleRun> runs)
    {
        runs.ToTable("scada_equipment_schedule_runs");
        runs.HasKey(run => new { run.ScheduleId, run.ScheduledAt });
    }
}

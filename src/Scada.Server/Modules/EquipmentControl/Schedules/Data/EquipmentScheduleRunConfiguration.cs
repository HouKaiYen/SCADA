using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Scada.Server.Modules.EquipmentControl.Schedules;

internal sealed class EquipmentScheduleRunConfiguration : IEntityTypeConfiguration<EquipmentScheduleRun>
{
    public void Configure(EntityTypeBuilder<EquipmentScheduleRun> runs)
    {
        runs.ToTable("scada_equipment_schedule_runs");
        runs.HasKey(run => new { run.ScheduleId, run.ScheduledAt });
        runs.Property(item => item.ScheduleId).HasComment("排程識別碼");
        runs.Property(item => item.ScheduledAt).HasComment("排定執行的時間");
        runs.Property(item => item.Outcome).HasComment("結果：submitted 已送出或失敗原因");
        runs.Property(item => item.CommandId).HasComment("送出的控制指令識別碼");
        runs.ToTable(table => table.HasComment("排程執行紀錄：每個排程時間點一筆，避免重複執行"));
    }
}

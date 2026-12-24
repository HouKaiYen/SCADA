using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Scada.Server.Modules.EquipmentControl.Schedules;

internal sealed class EquipmentScheduleRunConfiguration : IEntityTypeConfiguration<EquipmentScheduleRun>
{
    public void Configure(EntityTypeBuilder<EquipmentScheduleRun> runs)
    {
        runs.ToTable("scada_equipment_schedule_runs", table =>
            table.HasCheckConstraint("ck_equipment_schedule_runs_kind", "\"Kind\" IN ('control', 'arming', 'button', 'group')"));
        runs.HasKey(run => new { run.ScheduleId, run.PointId, run.Kind, run.ScheduledAt });
        runs.Property(item => item.ScheduleId).HasComment("排程識別碼");
        runs.Property(item => item.PointId).HasComment("對象識別碼（點位、虛擬按鍵或控制群組）；對象移除後保留，同一時間點仍不重複執行");
        runs.Property(item => item.Kind).HasMaxLength(8).HasComment("對象種類：control 控制、arming 警報開關、button 虛擬按鍵、group 控制群組");
        runs.Property(item => item.ScheduledAt).HasComment("排定執行的時間");
        runs.Property(item => item.Outcome).HasComment("結果：submitted 已送出，或未執行、失敗原因");
        runs.Property(item => item.CommandId).HasComment("送出的控制指令識別碼");
        runs.HasOne<ManagedSchedule>().WithMany().HasForeignKey(run => run.ScheduleId)
            .OnDelete(DeleteBehavior.Cascade).HasConstraintName("fk_equipment_schedule_runs_schedule");
        runs.ToTable(table => table.HasComment("排程執行紀錄：每個排程時間點一筆，避免重複執行"));
    }
}

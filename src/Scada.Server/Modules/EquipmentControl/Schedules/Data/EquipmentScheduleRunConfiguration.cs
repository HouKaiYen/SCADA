using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Scada.Server.Modules.EquipmentControl.Schedules;

internal sealed class EquipmentScheduleRunConfiguration : IEntityTypeConfiguration<EquipmentScheduleRun>
{
    public void Configure(EntityTypeBuilder<EquipmentScheduleRun> runs)
    {
        runs.ToTable("scada_equipment_schedule_runs", table =>
            table.HasCheckConstraint("ck_equipment_schedule_runs_kind", "kind IN ('control', 'arming', 'button', 'group')"));
        runs.HasKey(run => new { run.ScheduleId, run.PointId, run.Kind, run.ScheduledAt })
            .HasName("pk_equipment_schedule_runs");
        runs.Property(item => item.ScheduleId).HasColumnName("schedule_id").HasComment("排程識別碼");
        runs.Property(item => item.PointId).HasColumnName("point_id").HasComment("對象識別碼（點位、虛擬按鍵或控制群組）；對象移除後保留，同一時間點仍不重複執行");
        runs.Property(item => item.Kind).HasColumnName("kind").HasMaxLength(8).HasComment("對象種類：control 控制、arming 警報開關、button 虛擬按鍵、group 控制群組");
        runs.Property(item => item.ScheduledAt).HasColumnName("scheduled_at").HasComment("排定執行的時間");
        runs.Property(item => item.Outcome).HasColumnName("outcome").HasComment("結果：submitted 已送出，或未執行、失敗原因");
        runs.Property(item => item.CommandId).HasColumnName("command_id").HasComment("送出的控制指令識別碼");
        runs.HasOne<ManagedSchedule>().WithMany().HasForeignKey(run => run.ScheduleId)
            .OnDelete(DeleteBehavior.Cascade).HasConstraintName("fk_equipment_schedule_runs_schedule");
        runs.ToTable(table => table.HasComment("排程執行紀錄：每個排程時間點一筆，避免重複執行"));
    }
}

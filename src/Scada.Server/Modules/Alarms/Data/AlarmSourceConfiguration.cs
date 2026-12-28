using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Scada.Server.Modules.Points;

namespace Scada.Server.Modules.Alarms;

internal sealed class AlarmSourceConfiguration : IEntityTypeConfiguration<AlarmSource>
{
    public void Configure(EntityTypeBuilder<AlarmSource> entity)
    {
        entity.ToTable("scada_alarm_sources", table =>
        {
            table.HasCheckConstraint("ck_alarm_sources_condition", "condition IN ('equals', 'above', 'below')");
            table.HasCheckConstraint("ck_alarm_sources_threshold", "(condition IN ('above', 'below')) = (threshold IS NOT NULL)");
        });
        // 同一群組可包含一個多狀態點位的多個代碼
        entity.HasKey(item => new { item.RuleId, item.PointId, item.ActiveValue }).HasName("pk_alarm_sources");
        entity.Property(item => item.RuleId).HasColumnName("rule_id")
            .HasComment("警報規則識別碼");
        entity.Property(item => item.PointId).HasColumnName("point_id")
            .HasComment("來源點位識別碼");
        entity.Property(item => item.ActiveValue).HasColumnName("active_value")
            .HasComment("條件為 equals 時，點位等於此值視為警報");
        entity.Property(item => item.Condition).HasColumnName("condition").HasMaxLength(8).HasDefaultValue("equals").HasSentinel("equals")
            .HasComment("判斷條件：equals 等於、above 高於門檻、below 低於門檻");
        entity.Property(item => item.Threshold).HasColumnName("threshold")
            .HasComment("門檻值；above／below 必填，equals 必須為空");
        entity.Property(item => item.HasArming).HasColumnName("has_arming").HasDefaultValue(false)
            .HasComment("來源點位具備警報開關；開關關閉時不觸發");
        entity.Property(item => item.ChangedAt).HasColumnName("changed_at")
            .HasDefaultValueSql("clock_timestamp()").ValueGeneratedOnAdd()
            .HasComment("來源建立或隨點位設定重建的時間；採集以新設定跑完一輪前不判斷此來源");
        entity.HasIndex(item => item.PointId).HasDatabaseName("ix_alarm_sources_point");
        entity.HasOne<AlarmRule>().WithMany().HasForeignKey(item => item.RuleId).OnDelete(DeleteBehavior.Cascade)
            .HasConstraintName("fk_alarm_sources_rule");
        entity.HasOne<Point>().WithMany().HasForeignKey(item => item.PointId).OnDelete(DeleteBehavior.NoAction)
            .HasConstraintName("fk_alarm_sources_point");
        entity.ToTable(table => table.HasComment("警報來源：規則依哪些點位判斷"));
    }
}

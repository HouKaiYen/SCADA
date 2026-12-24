using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Scada.Server.Modules.EquipmentControl.Interlocks;
using Scada.Server.Modules.Points;

namespace Scada.Server.Modules.Alarms;

internal sealed class AlarmRuleConfiguration : IEntityTypeConfiguration<AlarmRule>
{
    public void Configure(EntityTypeBuilder<AlarmRule> entity)
    {
        entity.ToTable("scada_alarm_rules", table =>
        {
            table.HasCheckConstraint("ck_alarm_priority", "priority BETWEEN 1 AND 5");
            table.HasCheckConstraint("ck_alarm_rules_origin", "origin_code IS NULL OR origin_point_id IS NOT NULL");
        });
        entity.HasKey(item => item.Id);
        entity.Property(item => item.Id).HasColumnName("id")
            .HasComment("規則識別碼");
        entity.Property(item => item.Name).HasColumnName("name").HasMaxLength(160)
            .HasComment("警報名稱（警報文字）");
        entity.Property(item => item.Category).HasColumnName("category").HasMaxLength(80)
            .HasComment("分類（子系統）");
        entity.Property(item => item.Priority).HasColumnName("priority")
            .HasComment("優先級 1–5，1 最高");
        entity.Property(item => item.PagePath).HasColumnName("page_path").HasMaxLength(256)
            .HasComment("警報跳到的頁面路徑");
        entity.Property(item => item.OriginPointId).HasColumnName("origin_point_id")
            .HasComment("由點位警報自動產生時的來源點位；手動與群組規則為空");
        entity.Property(item => item.OriginCode).HasColumnName("origin_code")
            .HasComment("多狀態點位產生時對應的代碼；單一條件為空");
        entity.Property(item => item.Icon).HasColumnName("icon").HasMaxLength(64)
            .HasComment("警報群組在點位總表上的圖示代號；空值依分類推定");
        entity.Property(item => item.AutomationRuleId).HasColumnName("automation_rule_id")
            .HasComment("連動產生警報時的連動規則識別碼；一般警報規則為空");
        entity.HasOne<Point>().WithMany().HasForeignKey(item => item.OriginPointId)
            .OnDelete(DeleteBehavior.Cascade).HasConstraintName("fk_alarm_rules_origin_point");
        entity.HasOne<EquipmentInterlockRule>().WithMany().HasForeignKey(item => item.AutomationRuleId)
            .OnDelete(DeleteBehavior.Cascade).HasConstraintName("fk_alarm_rules_automation_rule");
        // 同一點位與代碼只產生一條規則（代碼為空也視為相同）
        entity.HasIndex(item => new { item.OriginPointId, item.OriginCode }).IsUnique().AreNullsDistinct(false)
            .HasFilter("origin_point_id IS NOT NULL").HasDatabaseName("ux_alarm_rules_origin");
        entity.ToTable(table => table.HasComment("警報規則"));
    }
}

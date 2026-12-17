using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Scada.Server.Modules.Alarms;

internal sealed class AlarmRuleConfiguration : IEntityTypeConfiguration<AlarmRule>
{
    public void Configure(EntityTypeBuilder<AlarmRule> entity)
    {
        entity.ToTable("scada_alarm_rules", table => table.HasCheckConstraint("ck_alarm_priority", "priority BETWEEN 1 AND 5"));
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
        entity.ToTable(table => table.HasComment("警報規則"));
    }
}

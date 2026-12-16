using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Scada.Server.Modules.Alarms;

internal sealed class AlarmRuleConfiguration : IEntityTypeConfiguration<AlarmRule>
{
    public void Configure(EntityTypeBuilder<AlarmRule> entity)
    {
        entity.ToTable("scada_alarm_rules", table => table.HasCheckConstraint("ck_alarm_priority", "priority BETWEEN 1 AND 5"));
        entity.HasKey(item => item.Id);
        entity.Property(item => item.Id).HasColumnName("id");
        entity.Property(item => item.Name).HasColumnName("name").HasMaxLength(160);
        entity.Property(item => item.Category).HasColumnName("category").HasMaxLength(80);
        entity.Property(item => item.Priority).HasColumnName("priority");
        entity.Property(item => item.PagePath).HasColumnName("page_path").HasMaxLength(256);
    }
}

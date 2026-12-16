using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Scada.Server.Modules.Points;

namespace Scada.Server.Modules.Alarms;

internal sealed class AlarmSourceConfiguration : IEntityTypeConfiguration<AlarmSource>
{
    public void Configure(EntityTypeBuilder<AlarmSource> entity)
    {
        entity.ToTable("scada_alarm_sources");
        entity.HasKey(item => new { item.RuleId, item.PointId });
        entity.Property(item => item.RuleId).HasColumnName("rule_id");
        entity.Property(item => item.PointId).HasColumnName("point_id");
        entity.Property(item => item.ActiveValue).HasColumnName("active_value");
        entity.HasOne<AlarmRule>().WithMany().HasForeignKey(item => item.RuleId).OnDelete(DeleteBehavior.NoAction);
        entity.HasOne<Point>().WithMany().HasForeignKey(item => item.PointId).OnDelete(DeleteBehavior.NoAction);
    }
}

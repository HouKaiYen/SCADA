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
        entity.Property(item => item.RuleId).HasColumnName("rule_id")
            .HasComment("警報規則識別碼");
        entity.Property(item => item.PointId).HasColumnName("point_id")
            .HasComment("來源點位識別碼");
        entity.Property(item => item.ActiveValue).HasColumnName("active_value")
            .HasComment("點位等於此值時視為警報");
        entity.HasOne<AlarmRule>().WithMany().HasForeignKey(item => item.RuleId).OnDelete(DeleteBehavior.NoAction);
        entity.HasOne<Point>().WithMany().HasForeignKey(item => item.PointId).OnDelete(DeleteBehavior.NoAction);
        entity.ToTable(table => table.HasComment("警報來源：規則依哪些點位判斷"));
    }
}

using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Scada.Server.Modules.Alarms;

internal sealed class AlarmEventConfiguration : IEntityTypeConfiguration<AlarmEvent>
{
    public void Configure(EntityTypeBuilder<AlarmEvent> entity)
    {
        entity.ToTable("scada_alarm_events");
        entity.HasKey(item => item.Id);
        entity.HasIndex(item => item.RuleId).IsUnique().HasFilter("recovered_at IS NULL");
        entity.HasIndex(item => new { item.RaisedAt, item.Id });
        entity.Property(item => item.Id).HasColumnName("id");
        entity.Property(item => item.RuleId).HasColumnName("rule_id");
        entity.Property(item => item.RaisedAt).HasColumnName("raised_at");
        entity.Property(item => item.RecoveredAt).HasColumnName("recovered_at");
        entity.Property(item => item.AcknowledgedAt).HasColumnName("acknowledged_at");
        entity.Property(item => item.AcknowledgedBy).HasColumnName("acknowledged_by").HasMaxLength(80);
        entity.Property(item => item.Incomplete).HasColumnName("incomplete");
        entity.Property(item => item.TriggeredPointIds).HasColumnName("triggered_point_ids");
        entity.HasOne<AlarmRule>().WithMany().HasForeignKey(item => item.RuleId).OnDelete(DeleteBehavior.NoAction);
    }
}

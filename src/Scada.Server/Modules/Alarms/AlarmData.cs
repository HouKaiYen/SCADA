using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;

namespace Scada.Server.Modules.Alarms;

internal sealed record AlarmRule(Guid Id, string Name, string Category, int Priority, string? PagePath);

internal sealed record AlarmSource(Guid RuleId, Guid PointId, double ActiveValue);

internal sealed class AlarmEvent
{
    public Guid Id { get; init; }
    public Guid RuleId { get; init; }
    public DateTime RaisedAt { get; init; }
    public DateTime? RecoveredAt { get; set; }
    public DateTime? AcknowledgedAt { get; set; }
    public string? AcknowledgedBy { get; set; }
    public bool Incomplete { get; set; }
    public Guid[] TriggeredPointIds { get; set; } = [];
}

internal static class AlarmData
{
    public static void Configure(ModelBuilder model)
    {
        model.Entity<AlarmRule>(entity =>
        {
            entity.ToTable("scada_alarm_rules", table => table.HasCheckConstraint("ck_alarm_priority", "priority BETWEEN 1 AND 5"));
            entity.HasKey(item => item.Id);
            entity.Property(item => item.Id).HasColumnName("id");
            entity.Property(item => item.Name).HasColumnName("name").HasMaxLength(160);
            entity.Property(item => item.Category).HasColumnName("category").HasMaxLength(80);
            entity.Property(item => item.Priority).HasColumnName("priority");
            entity.Property(item => item.PagePath).HasColumnName("page_path").HasMaxLength(256);
        });
        model.Entity<AlarmSource>(entity =>
        {
            entity.ToTable("scada_alarm_sources");
            entity.HasKey(item => new { item.RuleId, item.PointId });
            entity.Property(item => item.RuleId).HasColumnName("rule_id");
            entity.Property(item => item.PointId).HasColumnName("point_id");
            entity.Property(item => item.ActiveValue).HasColumnName("active_value");
            entity.HasOne<AlarmRule>().WithMany().HasForeignKey(item => item.RuleId).OnDelete(DeleteBehavior.NoAction);
            entity.HasOne<EquipmentData.Point>().WithMany().HasForeignKey(item => item.PointId).OnDelete(DeleteBehavior.NoAction);
        });
        model.Entity<AlarmEvent>(entity =>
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
        });
    }
}

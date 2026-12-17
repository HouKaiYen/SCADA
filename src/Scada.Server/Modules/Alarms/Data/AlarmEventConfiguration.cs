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
        entity.Property(item => item.Id).HasColumnName("id")
            .HasComment("事件識別碼");
        entity.Property(item => item.RuleId).HasColumnName("rule_id")
            .HasComment("警報規則識別碼");
        entity.Property(item => item.RaisedAt).HasColumnName("raised_at")
            .HasComment("發生時間");
        entity.Property(item => item.RecoveredAt).HasColumnName("recovered_at")
            .HasComment("恢復時間；尚未恢復為空");
        entity.Property(item => item.AcknowledgedAt).HasColumnName("acknowledged_at")
            .HasComment("確認時間；尚未確認為空");
        entity.Property(item => item.AcknowledgedBy).HasColumnName("acknowledged_by").HasMaxLength(80)
            .HasComment("確認者帳號");
        entity.Property(item => item.Incomplete).HasColumnName("incomplete")
            .HasComment("資料不完整（來源通訊異常，無法判斷）");
        entity.Property(item => item.TriggeredPointIds).HasColumnName("triggered_point_ids")
            .HasComment("觸發此事件的點位識別碼");
        entity.HasOne<AlarmRule>().WithMany().HasForeignKey(item => item.RuleId).OnDelete(DeleteBehavior.NoAction);
        entity.ToTable(table => table.HasComment("警報事件：每次發生一筆"));
    }
}

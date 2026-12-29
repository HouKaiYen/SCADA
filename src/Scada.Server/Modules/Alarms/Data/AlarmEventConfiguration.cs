using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Scada.Server.Modules.Alarms;

internal sealed class AlarmEventConfiguration : IEntityTypeConfiguration<AlarmEvent>
{
    public void Configure(EntityTypeBuilder<AlarmEvent> entity)
    {
        entity.ToTable("scada_alarm_events");
        entity.HasKey(item => item.Id).HasName("pk_alarm_events");
        entity.HasIndex(item => item.RuleId).IsUnique().HasFilter("recovered_at IS NULL")
            .HasDatabaseName("ux_alarm_events_active_rule");
        entity.HasIndex(item => item.RuleId, "ix_scada_alarm_events_rule_id");
        entity.HasIndex(item => new { item.RaisedAt, item.Id }).HasDatabaseName("ix_alarm_events_raised_at");
        // 即時警報與總覽只看未恢復或未確認的事件，不隨歷史筆數變慢
        entity.HasIndex(item => item.RaisedAt, "ix_scada_alarm_events_open")
            .HasFilter("recovered_at IS NULL OR acknowledged_at IS NULL");
        entity.Property(item => item.Id).HasColumnName("id")
            .HasComment("事件識別碼");
        entity.Property(item => item.RuleId).HasColumnName("rule_id")
            .HasComment("警報規則識別碼；規則移除後為空");
        entity.Property(item => item.RuleName).HasColumnName("rule_name").HasMaxLength(160)
            .HasComment("規則名稱快照：發生當下的規則名稱");
        entity.Property(item => item.RuleCategory).HasColumnName("rule_category").HasMaxLength(80)
            .HasComment("規則分類快照：發生當下的分類（子系統），沒有子系統快照時據以過濾查看權限");
        entity.Property(item => item.RulePagePath).HasColumnName("rule_page_path").HasMaxLength(256)
            .HasComment("連結畫面快照：發生當下規則連結的圖控或攝影機事件路徑，未設定為空");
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
        entity.Property(item => item.AlarmText).HasColumnName("alarm_text").HasMaxLength(160)
            .HasComment("警報文字快照：發生當下的警報文字");
        entity.Property(item => item.Priority).HasColumnName("priority")
            .HasComment("優先級快照：發生當下規則的優先級");
        entity.Property(item => item.Level).HasColumnName("level").HasMaxLength(8)
            .HasComment("等級快照（重大、一般、提示）；非點位警報產生的規則沒有等級");
        entity.Property(item => item.SubsystemId).HasColumnName("subsystem_id").HasMaxLength(80)
            .HasComment("子系統代碼快照");
        entity.Property(item => item.SubsystemName).HasColumnName("subsystem_name").HasMaxLength(80)
            .HasComment("子系統名稱快照");
        entity.Property(item => item.PageId).HasColumnName("page_id")
            .HasComment("頁面識別碼快照；設備未指定頁面或群組警報為空");
        entity.Property(item => item.PageName).HasColumnName("page_name").HasMaxLength(64)
            .HasComment("頁面名稱快照");
        entity.Property(item => item.EquipmentId).HasColumnName("equipment_id")
            .HasComment("設備識別碼快照；群組警報為空");
        entity.Property(item => item.EquipmentName).HasColumnName("equipment_name").HasMaxLength(160)
            .HasComment("設備名稱快照");
        entity.Property(item => item.PointId).HasColumnName("point_id")
            .HasComment("點位識別碼快照；群組警報有多個觸發點位時為空");
        entity.Property(item => item.PointName).HasColumnName("point_name")
            .HasComment("點位名稱快照");
        entity.Property(item => item.StateText).HasColumnName("state_text")
            .HasComment("狀態快照：觸發時卡片顯示的值（狀態文字、代碼文字，或高於／低於門檻與單位）");
        entity.Property(item => item.AutomationRule).HasColumnName("automation_rule").HasMaxLength(80)
            .HasComment("由連動觸發時的規則名稱快照；一般警報為空");
        entity.Property(item => item.TriggerValue).HasColumnName("trigger_value")
            .HasComment("觸發值快照：發生當下的工程值");
        entity.HasIndex(item => item.PageId).HasDatabaseName("ix_alarm_events_page");
        entity.HasIndex(item => item.EquipmentId).HasDatabaseName("ix_alarm_events_equipment");
        entity.HasOne<AlarmRule>().WithMany().HasForeignKey(item => item.RuleId).OnDelete(DeleteBehavior.SetNull)
            .HasConstraintName("fk_alarm_events_rule");
        entity.ToTable(table => table.HasComment("警報事件：每次發生一筆"));
    }
}

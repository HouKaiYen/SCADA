using Scada.Server.Modules.Equipment.AlarmSettings;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Scada.Server.Modules.Points;

namespace Scada.Server.Modules.Equipment;

internal sealed class EquipmentPointConfiguration : IEntityTypeConfiguration<EquipmentPoint>
{
    public void Configure(EntityTypeBuilder<EquipmentPoint> entity)
    {
        entity.ToTable("scada_equipment_points", table =>
        {
            table.HasComment("設備點位的顯示、控制與歷史設定；點位本身是 scada_points 的計算點位");
            table.HasCheckConstraint("ck_equipment_points_pulse", "NOT pulse OR writable");
            table.HasCheckConstraint("ck_equipment_points_feedback",
                "(writable OR (feedback_point_id IS NULL AND feedback_timeout_ms IS NULL)) AND feedback_point_id <> point_id");
            table.HasCheckConstraint("ck_equipment_points_feedback_timeout", "feedback_timeout_ms BETWEEN 100 AND 60000");
            table.HasCheckConstraint("ck_equipment_points_code_radix", "code_radix IN (10, 16)");
            table.HasCheckConstraint("ck_equipment_points_history", "history_period_sec > 0 AND history_change_by >= 0");
            table.HasCheckConstraint("ck_equipment_points_display_order", "display_order >= 0");
            table.HasCheckConstraint("ck_equipment_points_alarm_target",
                "(alarm_target_kind IS NULL OR alarm_target_kind IN ('page', 'locate')) AND " +
                "(alarm_target_kind IS NOT DISTINCT FROM 'page') = (alarm_target_subsystem_id IS NOT NULL) AND " +
                "(alarm_target_page_id IS NULL OR alarm_target_subsystem_id IS NOT NULL)");
        });
        entity.HasKey(item => item.PointId).HasName("pk_equipment_points");
        entity.Ignore(item => item.AlarmTarget);
        entity.Property(item => item.AlarmTargetKind).HasColumnName("alarm_target_kind").HasMaxLength(8)
            .HasComment("警報跳到：page 為指定頁面、locate 為警報位置與攝影機畫面；空值為沿用設備");
        entity.Property(item => item.AlarmTargetSubsystemId).HasColumnName("alarm_target_subsystem_id").HasMaxLength(32)
            .HasComment("警報跳到的子系統代碼；只有指定頁面時有值");
        entity.Property(item => item.AlarmTargetPageId).HasColumnName("alarm_target_page_id")
            .HasComment("警報跳到的頁面識別碼；頁面之後不再出現該設備時視為未設定");
        entity.HasAlternateKey(item => new { item.EquipmentId, item.PointId }).HasName("ux_equipment_points_equipment_point");
        entity.Property(item => item.PointId).HasColumnName("point_id").ValueGeneratedNever().HasComment("點位識別碼（對應 scada_points）");
        entity.Property(item => item.EquipmentId).HasColumnName("equipment_id").HasComment("所屬設備識別碼");
        entity.Property(item => item.DisplayOrder).HasColumnName("display_order").HasComment("在設備內的顯示順序，0 起算，同設備不可重複");
        entity.Property(item => item.Icon).HasColumnName("icon").HasMaxLength(64).HasComment("卡片圖示磚的圖示；空值依解碼方式預設");
        entity.Property(item => item.OffText).HasColumnName("off_text").HasMaxLength(64).HasComment("值為 0（關）時顯示的文字，例如停止");
        entity.Property(item => item.OnText).HasColumnName("on_text").HasMaxLength(64).HasComment("值為 1（開）時顯示的文字，例如運轉");
        entity.Property(item => item.Unit).HasColumnName("unit").HasMaxLength(32).HasComment("數值單位，例如 °C、kW");
        entity.Property(item => item.Writable).HasColumnName("writable").HasDefaultValue(false).HasComment("可控制（寫入）");
        entity.Property(item => item.Pulse).HasColumnName("pulse").HasDefaultValue(false).HasComment("按鈕式控制：只送出開（1）；僅可控制時可設定");
        entity.Property(item => item.FeedbackPointId).HasColumnName("feedback_point_id").HasComment("實際值點位：控制後依此確認設備是否動作；須為同設備的其他點位");
        entity.Property(item => item.FeedbackTimeoutMs).HasColumnName("feedback_timeout_ms").HasComment("等待實際值的逾時毫秒數，100–60000；空值用系統預設");
        entity.Property(item => item.CodeRadix).HasColumnName("code_radix").HasDefaultValue((short)10).HasSentinel((short)0)
            .HasComment("代碼輸入與顯示的進位：10 或 16；保存的代碼一律十進位");
        entity.Property(item => item.HistoryPeriodSec).HasColumnName("history_period_sec").HasComment("歷史固定儲存週期（秒）；空值：水電表沿用案場預設，其他數值點位不依週期記錄");
        entity.Property(item => item.HistoryChangeBy).HasColumnName("history_change_by").HasComment("數值變化超過此值就儲存。水電表：空值沿用案場預設、0 不依變化；其他數值點位：空值不依變化、0 有變動就儲存");
        entity.HasOne<Point>().WithOne().HasForeignKey<EquipmentPoint>(item => item.PointId)
            .OnDelete(DeleteBehavior.Cascade).HasConstraintName("fk_equipment_points_point");
        entity.HasOne<EquipmentItem>().WithMany().HasForeignKey(item => item.EquipmentId)
            .OnDelete(DeleteBehavior.Cascade).HasConstraintName("fk_equipment_points_equipment");
        entity.HasIndex(item => new { item.EquipmentId, item.DisplayOrder }).IsUnique().HasDatabaseName("ux_equipment_points_display_order");
        // 實際值點位以組合外鍵限制為同設備；刪除點位時只清空 feedback_point_id（於遷移以 SQL 設定）
        entity.HasOne<EquipmentPoint>().WithMany().HasForeignKey(item => new { item.EquipmentId, item.FeedbackPointId })
            .HasPrincipalKey(item => new { item.EquipmentId, item.PointId })
            .OnDelete(DeleteBehavior.ClientSetNull).HasConstraintName("fk_equipment_points_feedback");
    }
}

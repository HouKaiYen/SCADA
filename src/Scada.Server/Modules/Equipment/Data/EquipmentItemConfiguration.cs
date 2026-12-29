using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Scada.Server.Modules.Site;

namespace Scada.Server.Modules.Equipment;

internal sealed class EquipmentItemConfiguration : IEntityTypeConfiguration<EquipmentItem>
{
    public void Configure(EntityTypeBuilder<EquipmentItem> entity)
    {
        entity.ToTable("scada_equipment", table =>
        {
            table.HasComment("實體設備（例如 AHU、冰水主機），由多個設備點位組成");
            table.HasCheckConstraint("ck_equipment_name", "length(trim(name)) > 0");
            table.HasCheckConstraint("ck_equipment_alarm_target",
                "(alarm_target_kind IS NULL OR alarm_target_kind IN ('page', 'locate')) AND " +
                "(alarm_target_kind IS NOT DISTINCT FROM 'page') = (alarm_target_subsystem_id IS NOT NULL) AND " +
                "(alarm_target_page_id IS NULL OR alarm_target_subsystem_id IS NOT NULL)");
        });
        entity.HasKey(item => item.Id).HasName("pk_equipment");
        entity.Property(item => item.Id).HasColumnName("id").ValueGeneratedNever().HasComment("設備識別碼");
        entity.Property(item => item.Name).HasColumnName("name").HasMaxLength(160).HasComment("設備名稱，同子系統同頁面內忽略大小寫不可重複");
        entity.Property(item => item.SubsystemId).HasColumnName("subsystem_id").HasMaxLength(32).HasComment("所屬子系統代碼");
        entity.Property(item => item.PageId).HasColumnName("page_id").HasComment("所在頁面識別碼：警報文字與預設跳圖使用；不使用頁面的子系統（能源管理）為空");
        entity.Property(item => item.Icon).HasColumnName("icon").HasMaxLength(64).HasComment("圖控標記的設備圖示；空值依子系統預設");
        entity.Property(item => item.RunPointId).HasColumnName("run_point_id").HasComment("運轉狀態點位：設備圖示依此顯示運轉或停止；須為同設備的點位");
        entity.Property(item => item.ShowMarkerName).HasColumnName("show_marker_name").HasDefaultValue(false).HasComment("在平面圖標記下方顯示設備名稱");
        entity.Property(item => item.ShowBesidePlan).HasColumnName("show_beside_plan").HasDefaultValue(false).HasComment("卡片固定顯示在監控頁平面圖旁");
        entity.Property(item => item.Revision).HasColumnName("revision").IsConcurrencyToken().HasComment("修訂號，整批發布時比對以偵測多人同時修改");
        entity.Ignore(item => item.AlarmTarget);
        entity.Property(item => item.AlarmTargetKind).HasColumnName("alarm_target_kind").HasMaxLength(8)
            .HasComment("警報跳到：page 為指定頁面、locate 為警報位置與攝影機畫面；空值為沿用所在頁面");
        entity.Property(item => item.AlarmTargetSubsystemId).HasColumnName("alarm_target_subsystem_id").HasMaxLength(32)
            .HasComment("警報跳到的子系統代碼；只有指定頁面時有值");
        entity.Property(item => item.AlarmTargetPageId).HasColumnName("alarm_target_page_id")
            .HasComment("警報跳到的頁面識別碼；頁面之後不再出現該設備時視為未設定");
        // 所在頁面必須是子系統有配置的頁面；仍有設備時不可取消配置
        entity.HasOne<SiteSubsystemPage>().WithMany().HasForeignKey(item => new { item.SubsystemId, item.PageId })
            .OnDelete(DeleteBehavior.Restrict).HasConstraintName("fk_equipment_subsystem_page");
        entity.HasIndex(item => new { item.SubsystemId, item.PageId }).HasDatabaseName("ix_equipment_subsystem_page");
        // 運轉點位以組合外鍵限制為同設備；刪除點位時只清空 run_point_id（ON DELETE SET NULL (run_point_id)，於遷移以 SQL 設定）
        entity.HasOne<EquipmentPoint>().WithMany().HasForeignKey(item => new { item.Id, item.RunPointId })
            .HasPrincipalKey(point => new { point.EquipmentId, point.PointId })
            .OnDelete(DeleteBehavior.ClientSetNull).HasConstraintName("fk_equipment_run_point");
        // ux_equipment_name（subsystem_id, coalesce(page_id), lower(name) 唯一）為運算式索引，於遷移以 SQL 建立
    }
}

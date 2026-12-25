using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Scada.Server.Modules.Equipment;

internal sealed class PointAlarmConfiguration : IEntityTypeConfiguration<PointAlarm>
{
    public void Configure(EntityTypeBuilder<PointAlarm> entity)
    {
        entity.ToTable("scada_point_alarms", table =>
        {
            table.HasComment("點位警報設定；發布時產生對應的警報規則");
            table.HasCheckConstraint("ck_point_alarms_condition", "condition IN ('on', 'off', 'above', 'below', 'code')");
            table.HasCheckConstraint("ck_point_alarms_threshold",
                "(condition IN ('above', 'below')) = (threshold IS NOT NULL)");
            table.HasCheckConstraint("ck_point_alarms_level", "level IN (1, 3, 5)");
        });
        entity.HasKey(item => item.PointId).HasName("pk_point_alarms");
        entity.Property(item => item.PointId).HasColumnName("point_id").ValueGeneratedNever().HasComment("設備點位識別碼");
        entity.Property(item => item.Enabled).HasColumnName("enabled").HasComment("是否啟用警報");
        entity.Property(item => item.Condition).HasColumnName("condition").HasMaxLength(8)
            .HasComment("警報條件：on 為開、off 為關、above 高於門檻、below 低於門檻、code 依各代碼的等級");
        entity.Property(item => item.Threshold).HasColumnName("threshold").HasComment("門檻值；above／below 必填，其他條件必須為空");
        entity.Property(item => item.Text).HasColumnName("text").HasMaxLength(160).HasComment("警報文字");
        entity.Property(item => item.Level).HasColumnName("level").HasComment("警報等級：1 重大、3 一般、5 提示");
        entity.Property(item => item.ArmingSwitch).HasColumnName("arming_switch").HasDefaultValue(false).HasComment("具備警報開關：關閉時照常回報狀態但不產生警報");
        entity.HasOne<EquipmentPoint>().WithOne().HasForeignKey<PointAlarm>(item => item.PointId)
            .OnDelete(DeleteBehavior.Cascade).HasConstraintName("fk_point_alarms_point");
    }
}

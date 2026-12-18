using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Scada.Server.Modules.Equipment;

internal sealed class EquipmentLightingConfiguration : IEntityTypeConfiguration<EquipmentLighting>
{
    public void Configure(EntityTypeBuilder<EquipmentLighting> entity)
    {
        entity.ToTable("scada_equipment_lighting", table =>
        {
            table.HasComment("照明設備的功能格綁定（開關控制與調光）；沒有資料列代表沒有設定，狀態顯示沿用設備的運轉狀態點位");
            table.HasCheckConstraint("ck_equipment_lighting_mode", "dimmer_mode IN ('stepless', 'steps')");
            table.HasCheckConstraint("ck_equipment_lighting_range",
                "dimmer_mode IS DISTINCT FROM 'stepless' OR (dimmer_min IS NOT NULL AND dimmer_max IS NOT NULL AND dimmer_min < dimmer_max)");
        });
        entity.HasKey(item => item.EquipmentId).HasName("pk_equipment_lighting");
        entity.Property(item => item.EquipmentId).HasColumnName("equipment_id").ValueGeneratedNever().HasComment("設備識別碼");
        entity.Property(item => item.SwitchPointId).HasColumnName("switch_point_id").HasComment("開關控制點位：可控制的數位點位；須為同設備的點位，空值為沒有開關");
        entity.Property(item => item.DimmerMode).HasColumnName("dimmer_mode").HasMaxLength(16).HasComment("調光方式：stepless 無段（滑桿）、steps 按鍵（檔位）；空值為沒有調光");
        entity.Property(item => item.DimmerPointId).HasColumnName("dimmer_point_id").HasComment("調光點位：可控制的點位；須為同設備的點位，空值為尚未綁定位址");
        entity.Property(item => item.DimmerMin).HasColumnName("dimmer_min").HasComment("無段調光的最小值；按鍵調光為空");
        entity.Property(item => item.DimmerMax).HasColumnName("dimmer_max").HasComment("無段調光的最大值；須大於最小值，按鍵調光為空");
        entity.HasOne<EquipmentItem>().WithMany().HasForeignKey(item => item.EquipmentId)
            .OnDelete(DeleteBehavior.Cascade).HasConstraintName("fk_equipment_lighting_equipment");
        // 開關與調光點位以組合外鍵限制為同設備；刪除點位時只清空該欄（ON DELETE SET NULL (欄位)，於遷移以 SQL 設定）
        entity.HasOne<EquipmentPoint>().WithMany().HasForeignKey(item => new { item.EquipmentId, item.SwitchPointId })
            .HasPrincipalKey(point => new { point.EquipmentId, point.PointId })
            .OnDelete(DeleteBehavior.ClientSetNull).HasConstraintName("fk_equipment_lighting_switch");
        entity.HasOne<EquipmentPoint>().WithMany().HasForeignKey(item => new { item.EquipmentId, item.DimmerPointId })
            .HasPrincipalKey(point => new { point.EquipmentId, point.PointId })
            .OnDelete(DeleteBehavior.ClientSetNull).HasConstraintName("fk_equipment_lighting_dimmer");
    }
}

internal sealed class DimmerStepConfiguration : IEntityTypeConfiguration<DimmerStep>
{
    public void Configure(EntityTypeBuilder<DimmerStep> entity)
    {
        entity.ToTable("scada_equipment_dimmer_steps", table =>
        {
            table.HasComment("按鍵調光的檔位；每個檔位有名稱與按下時寫入的值");
            table.HasCheckConstraint("ck_equipment_dimmer_steps_order", "step_order >= 0");
        });
        entity.HasKey(item => new { item.EquipmentId, item.StepOrder }).HasName("pk_equipment_dimmer_steps");
        entity.Property(item => item.EquipmentId).HasColumnName("equipment_id").HasComment("設備識別碼");
        entity.Property(item => item.StepOrder).HasColumnName("step_order").HasComment("檔位的顯示順序，由左到右，0 起算");
        entity.Property(item => item.Name).HasColumnName("name").HasMaxLength(40).HasComment("檔位名稱，顯示在按鈕上；空白時顯示寫入的值");
        entity.Property(item => item.Value).HasColumnName("value").HasComment("按下此檔位時寫入調光點位的值；同設備內不可重複");
        entity.HasOne<EquipmentLighting>().WithMany().HasForeignKey(item => item.EquipmentId)
            .OnDelete(DeleteBehavior.Cascade).HasConstraintName("fk_equipment_dimmer_steps_lighting");
        entity.HasIndex(item => new { item.EquipmentId, item.Value }).IsUnique().HasDatabaseName("ux_equipment_dimmer_steps_value");
    }
}

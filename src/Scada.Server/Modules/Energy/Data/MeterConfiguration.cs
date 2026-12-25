using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Scada.Server.Modules.Equipment;
using Scada.Server.Modules.Points;

namespace Scada.Server.Modules.Energy;

internal sealed class MeterConfiguration : IEntityTypeConfiguration<Meter>
{
    public void Configure(EntityTypeBuilder<Meter> entity)
    {
        entity.ToTable("scada_meters", table =>
        {
            table.HasComment("水電表設定");
            table.HasCheckConstraint("ck_meters_kind", "kind IN ('electric', 'water')");
        });
        entity.HasKey(item => item.EquipmentId).HasName("pk_meters");
        entity.Property(item => item.EquipmentId).HasColumnName("equipment_id").ValueGeneratedNever().HasComment("設備識別碼");
        entity.Property(item => item.Kind).HasColumnName("kind").HasMaxLength(16).HasComment("表的類型：electric 電表、water 水表");
        entity.Property(item => item.ModuleId).HasColumnName("module_id").HasComment("工程區為此表選用的通訊模組；未選擇為空");
        entity.Property(item => item.CustomItems).HasColumnName("custom_items").HasComment("是否自選量測項目；否則為全部項目");
        entity.Property(item => item.Revision).HasColumnName("revision").IsConcurrencyToken().HasComment("修訂號，偵測多人同時修改");
        entity.HasOne<EquipmentItem>().WithOne().HasForeignKey<Meter>(item => item.EquipmentId)
            .OnDelete(DeleteBehavior.Cascade).HasConstraintName("fk_meters_equipment");
        entity.HasOne<Device>().WithMany().HasForeignKey(item => item.ModuleId)
            .OnDelete(DeleteBehavior.SetNull).HasConstraintName("fk_meters_module");
    }
}

internal sealed class MeterItemSelectionConfiguration : IEntityTypeConfiguration<MeterItemSelection>
{
    public void Configure(EntityTypeBuilder<MeterItemSelection> entity)
    {
        entity.ToTable("scada_meter_items", table =>
        {
            table.HasComment("水電表勾選的量測項目與卡片顯示項目");
            table.HasCheckConstraint("ck_meter_items_usage", "usage IN ('measure', 'display')");
        });
        entity.HasKey(item => new { item.EquipmentId, item.Usage, item.Item }).HasName("pk_meter_items");
        entity.Property(item => item.EquipmentId).HasColumnName("equipment_id").HasComment("設備識別碼");
        entity.Property(item => item.Usage).HasColumnName("usage").HasMaxLength(16)
            .HasComment("用途：measure 設備與點位勾選的項目、display 卡片自選顯示項目");
        entity.Property(item => item.Item).HasColumnName("item").HasMaxLength(32).HasComment("量測項目代碼");
        entity.HasOne<Meter>().WithMany().HasForeignKey(item => item.EquipmentId)
            .OnDelete(DeleteBehavior.Cascade).HasConstraintName("fk_meter_items_meter");
    }
}

internal sealed class MeterPointItemConfiguration : IEntityTypeConfiguration<MeterPointItem>
{
    public void Configure(EntityTypeBuilder<MeterPointItem> entity)
    {
        entity.ToTable("scada_meter_points", table => table.HasComment("水電表點位對應的量測項目"));
        entity.HasKey(item => item.PointId).HasName("pk_meter_points");
        entity.Property(item => item.PointId).HasColumnName("point_id").ValueGeneratedNever().HasComment("設備點位識別碼");
        entity.Property(item => item.EquipmentId).HasColumnName("equipment_id").HasComment("設備識別碼");
        entity.Property(item => item.Item).HasColumnName("item").HasMaxLength(32).HasComment("量測項目代碼");
        entity.HasIndex(item => new { item.EquipmentId, item.Item }).IsUnique().HasDatabaseName("ux_meter_points_item");
        entity.HasOne<Meter>().WithMany().HasForeignKey(item => item.EquipmentId)
            .OnDelete(DeleteBehavior.Cascade).HasConstraintName("fk_meter_points_meter");
        entity.HasOne<EquipmentPoint>().WithOne().HasForeignKey<MeterPointItem>(item => item.PointId)
            .OnDelete(DeleteBehavior.Cascade).HasConstraintName("fk_meter_points_point");
    }
}

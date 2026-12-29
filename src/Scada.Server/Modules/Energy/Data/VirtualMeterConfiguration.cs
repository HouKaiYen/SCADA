using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Scada.Server.Modules.Equipment;

namespace Scada.Server.Modules.Energy;

internal sealed class VirtualMeterConfiguration : IEntityTypeConfiguration<VirtualMeter>
{
    public void Configure(EntityTypeBuilder<VirtualMeter> entity)
    {
        entity.ToTable("scada_virtual_meters", table =>
        {
            table.HasComment("虛擬電表");
            table.HasCheckConstraint("ck_virtual_meters_name", "length(trim(name)) > 0");
            table.HasCheckConstraint("ck_virtual_meters_items", "show_power OR show_reactive_power OR show_power_factor OR show_energy");
        });
        entity.HasKey(item => item.Id).HasName("pk_virtual_meters");
        entity.Property(item => item.Id).HasColumnName("id").ValueGeneratedNever().HasComment("虛擬電表識別碼");
        entity.Property(item => item.Name).HasColumnName("name").HasMaxLength(160).HasComment("名稱，不可重複");
        entity.Property(item => item.ShowPower).HasColumnName("show_power").HasComment("卡片是否顯示功率");
        entity.Property(item => item.ShowReactivePower).HasColumnName("show_reactive_power").HasComment("卡片是否顯示虛功率");
        entity.Property(item => item.ShowPowerFactor).HasColumnName("show_power_factor").HasComment("卡片是否顯示功率因數");
        entity.Property(item => item.ShowEnergy).HasColumnName("show_energy").HasComment("卡片是否顯示累計電量");
        entity.Property(item => item.Revision).HasColumnName("revision").IsConcurrencyToken().HasComment("修訂號，偵測多人同時修改");
        entity.HasIndex(item => item.Name).IsUnique().HasDatabaseName("ux_virtual_meters_name");
    }
}

internal sealed class VirtualMeterMemberConfiguration : IEntityTypeConfiguration<VirtualMeterMember>
{
    public void Configure(EntityTypeBuilder<VirtualMeterMember> entity)
    {
        entity.ToTable("scada_virtual_meter_members", table => table.HasComment("虛擬電表包含的實體電表"));
        entity.HasKey(item => new { item.VirtualMeterId, item.EquipmentId }).HasName("pk_virtual_meter_members");
        entity.Property(item => item.VirtualMeterId).HasColumnName("virtual_meter_id").HasComment("虛擬電表識別碼");
        entity.Property(item => item.EquipmentId).HasColumnName("equipment_id").HasComment("實體電表的設備識別碼");
        entity.HasOne<VirtualMeter>().WithMany().HasForeignKey(item => item.VirtualMeterId)
            .OnDelete(DeleteBehavior.Cascade).HasConstraintName("fk_virtual_meter_members_meter");
        entity.HasOne<EquipmentItem>().WithMany().HasForeignKey(item => item.EquipmentId)
            .OnDelete(DeleteBehavior.Cascade).HasConstraintName("fk_virtual_meter_members_equipment");
    }
}

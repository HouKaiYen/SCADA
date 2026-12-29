using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Scada.Server.Modules.Points;

namespace Scada.Server.Modules.Communication.Modbus;

internal sealed class ModbusDeviceConfiguration : IEntityTypeConfiguration<ModbusDevice>
{
    public void Configure(EntityTypeBuilder<ModbusDevice> entity)
    {
        entity.ToTable("scada_modbus_devices", table =>
        {
            table.HasCheckConstraint("ck_modbus_device_unit_id",
                "(transport = 'tcp' AND unit_id BETWEEN 0 AND 255) OR (transport = 'rtu' AND unit_id BETWEEN 1 AND 247)");
            table.HasCheckConstraint("ck_modbus_device_register_block",
                $"register_block BETWEEN 1 AND {ModbusDevice.MaxRegisterBlock}");
            table.HasCheckConstraint("ck_modbus_device_coil_block",
                $"coil_block BETWEEN 1 AND {ModbusDevice.MaxCoilBlock}");
        });
        entity.HasKey(item => item.DeviceId).HasName("pk_modbus_devices");
        entity.HasIndex(item => new { item.ConnectionId, item.UnitId }).IsUnique()
            .HasDatabaseName("ux_modbus_devices_connection_unit");
        entity.HasOne<Device>().WithOne().HasForeignKey<ModbusDevice>(item => item.DeviceId)
            .OnDelete(DeleteBehavior.NoAction).HasConstraintName("fk_modbus_devices_device");
        entity.HasOne<ModbusConnection>().WithMany().HasForeignKey(item => new { item.ConnectionId, item.Transport })
            .HasPrincipalKey(item => new { item.Id, item.Transport }).OnDelete(DeleteBehavior.NoAction)
            .HasConstraintName("fk_modbus_devices_connection");
        entity.Property(item => item.DeviceId).HasColumnName("device_id").ValueGeneratedNever()
            .HasComment("設備識別碼（對應 scada_devices）");
        entity.Property(item => item.ConnectionId).HasColumnName("connection_id")
            .HasComment("連線識別碼");
        entity.Property(item => item.Transport).HasColumnName("transport")
            .HasComment("傳輸方式，與連線相同，用於檢查 Unit ID 範圍");
        entity.Property(item => item.UnitId).HasColumnName("unit_id")
            .HasComment("Modbus Unit ID（站號）");
        entity.Property(item => item.Enabled).HasColumnName("enabled").HasDefaultValue(true)
            .HasComment("是否啟用輪詢；停用時採集不讀取此站號，其點位品質為已停用");
        entity.Property(item => item.RegisterBlock).HasColumnName("register_block")
            .HasComment("批次讀取每次最多的暫存器數（1–125），空值使用預設 64");
        entity.Property(item => item.CoilBlock).HasColumnName("coil_block")
            .HasComment("批次讀取每次最多的線圈與接點數（1–2000），空值使用預設 512");
        entity.Property(item => item.TemplateName).HasColumnName("template_name").HasMaxLength(ModbusDevice.TemplateNameLength)
            .HasComment("建立模組時選用的設備設定檔型號名稱；未使用為空，設定檔之後改名或刪除不影響");
        entity.ToTable(table => table.HasComment("Modbus 站號：設備所用的連線與 Unit ID"));
    }
}

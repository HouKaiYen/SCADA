using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Scada.Server.Modules.Points;

namespace Scada.Server.Modules.Acquisition.Modbus;

internal sealed class ModbusDeviceConfiguration : IEntityTypeConfiguration<ModbusDevice>
{
    public void Configure(EntityTypeBuilder<ModbusDevice> entity)
    {
        entity.ToTable("scada_modbus_devices", table => table.HasCheckConstraint("ck_modbus_device_unit_id",
            "(transport = 'tcp' AND unit_id BETWEEN 0 AND 255) OR (transport = 'rtu' AND unit_id BETWEEN 1 AND 247)"));
        entity.HasKey(item => item.DeviceId);
        entity.HasIndex(item => new { item.ConnectionId, item.UnitId }).IsUnique();
        entity.HasOne<Device>().WithOne().HasForeignKey<ModbusDevice>(item => item.DeviceId)
            .OnDelete(DeleteBehavior.NoAction);
        entity.HasOne<ModbusConnection>().WithMany().HasForeignKey(item => new { item.ConnectionId, item.Transport })
            .HasPrincipalKey(item => new { item.Id, item.Transport }).OnDelete(DeleteBehavior.NoAction);
        entity.Property(item => item.DeviceId).HasColumnName("device_id").ValueGeneratedNever();
        entity.Property(item => item.ConnectionId).HasColumnName("connection_id");
        entity.Property(item => item.Transport).HasColumnName("transport");
        entity.Property(item => item.UnitId).HasColumnName("unit_id");
    }
}

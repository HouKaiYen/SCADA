using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;

namespace Scada.Server.Modules.Acquisition.Modbus;

internal sealed record ModbusConnection(
    Guid Id, string Transport, string? Host, int? Port, string? SerialPort,
    int? BaudRate, int? DataBits, string? Parity, int? StopBits);

internal sealed record ModbusDevice(Guid DeviceId, Guid ConnectionId, string Transport, int UnitId);

internal sealed record ModbusPoint(Guid PointId, string Area, int Address);

internal static class ModbusData
{
    public static void Configure(ModelBuilder model)
    {
        model.Entity<ModbusConnection>(entity =>
        {
            entity.ToTable("scada_modbus_connections", table =>
                table.HasCheckConstraint("ck_modbus_connection_parameters", """
                    (transport = 'tcp' AND host IS NOT NULL AND btrim(host) <> ''
                        AND port IS NOT NULL AND port BETWEEN 1 AND 65535
                        AND serial_port IS NULL AND baud_rate IS NULL AND data_bits IS NULL
                        AND parity IS NULL AND stop_bits IS NULL)
                    OR
                    (transport = 'rtu' AND host IS NULL AND port IS NULL
                        AND serial_port IS NOT NULL AND serial_port ~ '^COM[1-9][0-9]*$'
                        AND baud_rate IS NOT NULL AND baud_rate > 0 AND data_bits = 8 AND data_bits IS NOT NULL
                        AND parity IS NOT NULL AND parity IN ('none', 'even', 'odd')
                        AND stop_bits IS NOT NULL AND stop_bits IN (1, 2))
                    """));
            entity.HasKey(item => item.Id);
            entity.HasAlternateKey(item => new { item.Id, item.Transport });
            entity.HasIndex(item => item.SerialPort).IsUnique();
            entity.Property(item => item.Id).HasColumnName("id");
            entity.Property(item => item.Transport).HasColumnName("transport");
            entity.Property(item => item.Host).HasColumnName("host");
            entity.Property(item => item.Port).HasColumnName("port");
            entity.Property(item => item.SerialPort).HasColumnName("serial_port");
            entity.Property(item => item.BaudRate).HasColumnName("baud_rate");
            entity.Property(item => item.DataBits).HasColumnName("data_bits");
            entity.Property(item => item.Parity).HasColumnName("parity");
            entity.Property(item => item.StopBits).HasColumnName("stop_bits");
        });

        model.Entity<ModbusDevice>(entity =>
        {
            entity.ToTable("scada_modbus_devices", table => table.HasCheckConstraint("ck_modbus_device_unit_id",
                "(transport = 'tcp' AND unit_id BETWEEN 0 AND 255) OR (transport = 'rtu' AND unit_id BETWEEN 1 AND 247)"));
            entity.HasKey(item => item.DeviceId);
            entity.HasIndex(item => new { item.ConnectionId, item.UnitId }).IsUnique();
            entity.HasOne<EquipmentData.Device>().WithOne().HasForeignKey<ModbusDevice>(item => item.DeviceId)
                .OnDelete(DeleteBehavior.NoAction);
            entity.HasOne<ModbusConnection>().WithMany().HasForeignKey(item => new { item.ConnectionId, item.Transport })
                .HasPrincipalKey(item => new { item.Id, item.Transport }).OnDelete(DeleteBehavior.NoAction);
            entity.Property(item => item.DeviceId).HasColumnName("device_id").ValueGeneratedNever();
            entity.Property(item => item.ConnectionId).HasColumnName("connection_id");
            entity.Property(item => item.Transport).HasColumnName("transport");
            entity.Property(item => item.UnitId).HasColumnName("unit_id");
        });

        model.Entity<ModbusPoint>(entity =>
        {
            entity.ToTable("scada_modbus_points", table => table.HasCheckConstraint("ck_modbus_point_address",
                "area IN ('coil', 'discreteInput', 'inputRegister', 'holdingRegister') AND address BETWEEN 0 AND 65535"));
            entity.HasKey(item => item.PointId);
            entity.HasOne<EquipmentData.Point>().WithOne().HasForeignKey<ModbusPoint>(item => item.PointId)
                .OnDelete(DeleteBehavior.NoAction);
            entity.Property(item => item.PointId).HasColumnName("point_id").ValueGeneratedNever();
            entity.Property(item => item.Area).HasColumnName("area");
            entity.Property(item => item.Address).HasColumnName("address");
        });
    }
}

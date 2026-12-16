using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Scada.Server.Modules.Acquisition.Modbus;

internal sealed class ModbusConnectionConfiguration : IEntityTypeConfiguration<ModbusConnection>
{
    public void Configure(EntityTypeBuilder<ModbusConnection> entity)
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
    }
}

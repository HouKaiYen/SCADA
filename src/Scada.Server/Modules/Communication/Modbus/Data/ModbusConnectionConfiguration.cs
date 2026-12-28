using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Scada.Server.Modules.Communication.Modbus;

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
        entity.ToTable(table =>
        {
            table.HasCheckConstraint("ck_modbus_connection_timeout", "timeout_ms BETWEEN 100 AND 10000");
            table.HasCheckConstraint("ck_modbus_connection_retries", "retries BETWEEN 0 AND 5");
            table.HasCheckConstraint("ck_modbus_connection_round_pause", "round_pause_ms BETWEEN 0 AND 60000");
            table.HasCheckConstraint("ck_modbus_connection_retry_after", "retry_after_sec BETWEEN 1 AND 3600");
            table.HasCheckConstraint("ck_modbus_connection_request_pause", "request_pause_ms BETWEEN 0 AND 5000");
        });
        entity.HasKey(item => item.Id).HasName("pk_modbus_connections");
        entity.HasAlternateKey(item => new { item.Id, item.Transport }).HasName("ak_modbus_connections_id_transport");
        entity.HasIndex(item => item.SerialPort).IsUnique().HasDatabaseName("ux_modbus_connections_serial_port");
        entity.HasIndex(item => new { item.Host, item.Port }).IsUnique().HasFilter("transport = 'tcp'")
            .HasDatabaseName("ux_modbus_connections_tcp_endpoint");
        entity.Property(item => item.Id).HasColumnName("id")
            .HasComment("連線識別碼");
        entity.Property(item => item.Transport).HasColumnName("transport")
            .HasComment("傳輸方式：tcp 或 rtu");
        entity.Property(item => item.Host).HasColumnName("host")
            .HasComment("TCP 主機位址（rtu 時為空）");
        entity.Property(item => item.Port).HasColumnName("port")
            .HasComment("TCP 埠號（rtu 時為空）");
        entity.Property(item => item.SerialPort).HasColumnName("serial_port")
            .HasComment("RTU 序列埠名稱，例如 COM3（tcp 時為空）");
        entity.Property(item => item.BaudRate).HasColumnName("baud_rate")
            .HasComment("RTU 鮑率");
        entity.Property(item => item.DataBits).HasColumnName("data_bits")
            .HasComment("RTU 資料位元數");
        entity.Property(item => item.Parity).HasColumnName("parity")
            .HasComment("RTU 同位檢查");
        entity.Property(item => item.StopBits).HasColumnName("stop_bits")
            .HasComment("RTU 停止位元數");
        entity.Property(item => item.TimeoutMs).HasColumnName("timeout_ms").HasDefaultValue(1000)
            .HasComment("等待回應的逾時（毫秒），100–10000");
        entity.Property(item => item.Retries).HasColumnName("retries").HasDefaultValue(1)
            .HasComment("逾時後的重試次數，0–5");
        // 0 是有效的設定；以 -1 代表未指定，才不會存成預設值
        entity.Property(item => item.RoundPauseMs).HasColumnName("round_pause_ms").HasDefaultValue(RoundPause.Network)
            .HasSentinel(-1).HasComment("每輪讀完後的休息時間（毫秒），0–60000；0 為立即再讀");
        entity.Property(item => item.RetryAfterSeconds).HasColumnName("retry_after_sec")
            .HasDefaultValue(ModbusConnection.DefaultRetryAfterSeconds)
            .HasComment("同線還有其他設備正常時，斷線的設備隔多久再試（秒），1–3600");
        entity.Property(item => item.RequestPauseMs).HasColumnName("request_pause_ms").HasDefaultValue(0)
            .HasComment("前一次詢問結束到下一次詢問之間至少隔多久（毫秒），0–5000；0 為不等待");
        entity.Property(item => item.Enabled).HasColumnName("enabled").HasDefaultValue(true)
            .HasComment("是否啟用輪詢；停用時採集不讀取此連線下任何站號，其點位品質為已停用");
        entity.ToTable(table => table.HasComment("Modbus 連線：TCP 主機或 RTU 序列埠"));
    }
}

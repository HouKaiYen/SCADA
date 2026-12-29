using System.Net;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Scada.Server.Modules.Points;

namespace Scada.Server.Modules.Communication.Bacnet;

internal sealed class BacnetDeviceConfiguration : IEntityTypeConfiguration<BacnetDevice>
{
    public void Configure(EntityTypeBuilder<BacnetDevice> entity)
    {
        entity.ToTable("scada_bacnet_devices", table => table.HasCheckConstraint("ck_bacnet_ip_endpoint",
            "family(address) = 4 AND masklen(address) = 32 AND port BETWEEN 1 AND 65535"));
        entity.ToTable(table =>
            table.HasCheckConstraint("ck_bacnet_device_round_pause", "round_pause_ms BETWEEN 0 AND 60000"));
        entity.HasKey(item => item.DeviceId).HasName("pk_bacnet_devices");
        // IP 與埠不可重複由唯一索引 ux_bacnet_devices_endpoint 保證；EF 不支援以 IPAddress 作為索引鍵，索引由遷移以 SQL 建立
        entity.HasOne<Device>().WithOne().HasForeignKey<BacnetDevice>(item => item.DeviceId)
            .OnDelete(DeleteBehavior.NoAction).HasConstraintName("fk_bacnet_devices_device");
        entity.Property(item => item.DeviceId).HasColumnName("device_id").ValueGeneratedNever()
            .HasComment("設備識別碼（對應 scada_devices）");
        entity.Property(item => item.Address).HasColumnName("address")
            .HasComment("IPv4 位址");
        entity.Property(item => item.Port).HasColumnName("port")
            .HasComment("UDP 埠號，1–65535");
        // 0 是有效的設定；以 -1 代表未指定，才不會存成預設值
        entity.Property(item => item.RoundPauseMs).HasColumnName("round_pause_ms").HasDefaultValue(RoundPause.Network)
            .HasSentinel(-1).HasComment("每輪讀完後的休息時間（毫秒），0–60000；0 為立即再讀");
        entity.Property(item => item.Enabled).HasColumnName("enabled").HasDefaultValue(true)
            .HasComment("是否啟用輪詢；停用時採集不讀取此設備，其點位品質為已停用");
        entity.ToTable(table => table.HasComment("BACnet/IP 設備的連線位址"));
    }
}

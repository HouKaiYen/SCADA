using System.Net;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Scada.Server.Modules.Points;

namespace Scada.Server.Modules.Acquisition.Bacnet;

internal sealed class BacnetDeviceConfiguration : IEntityTypeConfiguration<BacnetDevice>
{
    public void Configure(EntityTypeBuilder<BacnetDevice> entity)
    {
        entity.ToTable("scada_bacnet_devices", table => table.HasCheckConstraint("ck_bacnet_ip_endpoint",
            "family(address) = 4 AND masklen(address) = 32 AND port BETWEEN 1 AND 65535"));
        entity.HasKey(item => item.DeviceId);
        entity.HasOne<Device>().WithOne().HasForeignKey<BacnetDevice>(item => item.DeviceId)
            .OnDelete(DeleteBehavior.NoAction);
        entity.Property(item => item.DeviceId).HasColumnName("device_id").ValueGeneratedNever()
            .HasComment("設備識別碼（對應 scada_devices）");
        entity.Property(item => item.Address).HasColumnName("address")
            .HasComment("IPv4 位址");
        entity.Property(item => item.Port).HasColumnName("port")
            .HasComment("UDP 埠號，1–65535");
        entity.ToTable(table => table.HasComment("BACnet/IP 設備的連線位址"));
    }
}

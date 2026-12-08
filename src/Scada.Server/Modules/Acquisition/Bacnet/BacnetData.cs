using System.Net;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;

namespace Scada.Server.Modules.Acquisition.Bacnet;

internal sealed record BacnetDevice(Guid DeviceId, IPAddress Address, int Port);
internal sealed record BacnetPoint(Guid PointId, int ObjectType, int ObjectInstance, int PropertyId);

internal static class BacnetData
{
    public static void Configure(ModelBuilder model)
    {
        model.Entity<BacnetDevice>(entity =>
        {
            entity.ToTable("scada_bacnet_devices", table => table.HasCheckConstraint("ck_bacnet_ip_endpoint",
                "family(address) = 4 AND masklen(address) = 32 AND port BETWEEN 1 AND 65535"));
            entity.HasKey(item => item.DeviceId);
            entity.HasOne<EquipmentData.Device>().WithOne().HasForeignKey<BacnetDevice>(item => item.DeviceId)
                .OnDelete(DeleteBehavior.NoAction);
            entity.Property(item => item.DeviceId).HasColumnName("device_id").ValueGeneratedNever();
            entity.Property(item => item.Address).HasColumnName("address");
            entity.Property(item => item.Port).HasColumnName("port");
        });
        model.Entity<BacnetPoint>(entity =>
        {
            entity.ToTable("scada_bacnet_points", table => table.HasCheckConstraint("ck_bacnet_object_property",
                "object_type BETWEEN 0 AND 1023 AND object_instance BETWEEN 0 AND 4194302 AND property_id BETWEEN 0 AND 4194303"));
            entity.HasKey(item => item.PointId);
            entity.HasOne<EquipmentData.Point>().WithOne().HasForeignKey<BacnetPoint>(item => item.PointId)
                .OnDelete(DeleteBehavior.NoAction);
            entity.Property(item => item.PointId).HasColumnName("point_id").ValueGeneratedNever();
            entity.Property(item => item.ObjectType).HasColumnName("object_type");
            entity.Property(item => item.ObjectInstance).HasColumnName("object_instance");
            entity.Property(item => item.PropertyId).HasColumnName("property_id");
        });
    }
}

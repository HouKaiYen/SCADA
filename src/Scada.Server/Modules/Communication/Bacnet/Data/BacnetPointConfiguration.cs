using System.Net;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Scada.Server.Modules.Points;

namespace Scada.Server.Modules.Communication.Bacnet;

internal sealed class BacnetPointConfiguration : IEntityTypeConfiguration<BacnetPoint>
{
    public void Configure(EntityTypeBuilder<BacnetPoint> entity)
    {
        entity.ToTable("scada_bacnet_points", table => table.HasCheckConstraint("ck_bacnet_object_property",
            "object_type BETWEEN 0 AND 1023 AND object_instance BETWEEN 0 AND 4194302 AND property_id BETWEEN 0 AND 4194303"));
        entity.HasKey(item => item.PointId).HasName("pk_bacnet_points");
        entity.HasOne<Point>().WithOne().HasForeignKey<BacnetPoint>(item => item.PointId)
            .OnDelete(DeleteBehavior.NoAction).HasConstraintName("fk_bacnet_points_point");
        entity.Property(item => item.PointId).HasColumnName("point_id").ValueGeneratedNever()
            .HasComment("點位識別碼（對應 scada_points）");
        entity.Property(item => item.ObjectType).HasColumnName("object_type")
            .HasComment("BACnet 物件類型代碼");
        entity.Property(item => item.ObjectInstance).HasColumnName("object_instance")
            .HasComment("BACnet 物件編號");
        entity.Property(item => item.PropertyId).HasColumnName("property_id")
            .HasComment("BACnet 屬性代碼");
        entity.ToTable(table => table.HasComment("BACnet 點位對應的物件與屬性"));
    }
}

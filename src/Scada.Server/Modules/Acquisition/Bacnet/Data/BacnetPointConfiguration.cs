using System.Net;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Scada.Server.Modules.Points;

namespace Scada.Server.Modules.Acquisition.Bacnet;

internal sealed class BacnetPointConfiguration : IEntityTypeConfiguration<BacnetPoint>
{
    public void Configure(EntityTypeBuilder<BacnetPoint> entity)
    {
        entity.ToTable("scada_bacnet_points", table => table.HasCheckConstraint("ck_bacnet_object_property",
            "object_type BETWEEN 0 AND 1023 AND object_instance BETWEEN 0 AND 4194302 AND property_id BETWEEN 0 AND 4194303"));
        entity.HasKey(item => item.PointId);
        entity.HasOne<Point>().WithOne().HasForeignKey<BacnetPoint>(item => item.PointId)
            .OnDelete(DeleteBehavior.NoAction);
        entity.Property(item => item.PointId).HasColumnName("point_id").ValueGeneratedNever();
        entity.Property(item => item.ObjectType).HasColumnName("object_type");
        entity.Property(item => item.ObjectInstance).HasColumnName("object_instance");
        entity.Property(item => item.PropertyId).HasColumnName("property_id");
    }
}

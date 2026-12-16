using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Scada.Server.Modules.Points;

internal sealed class PointConfiguration : IEntityTypeConfiguration<Point>
{
    public void Configure(EntityTypeBuilder<Point> entity)
    {
        entity.ToTable("scada_points", table => table.HasCheckConstraint("scada_points_name_check", "length(trim(name)) > 0"));
        entity.HasKey(item => item.Id).HasName("scada_points_pkey");
        entity.Property(item => item.Id).HasColumnName("id").HasDefaultValueSql("gen_random_uuid()");
        entity.Property(item => item.DeviceId).HasColumnName("device_id");
        entity.Property(item => item.Name).HasColumnName("name");
        entity.Property(item => item.Enabled).HasColumnName("enabled").HasDefaultValue(false);
        entity.Property(item => item.IsCalculated).HasColumnName("is_calculated").HasDefaultValue(false);
        entity.HasOne<Device>().WithMany().HasForeignKey(item => item.DeviceId)
            .OnDelete(DeleteBehavior.NoAction).HasConstraintName("scada_points_device_id_fkey");
    }
}

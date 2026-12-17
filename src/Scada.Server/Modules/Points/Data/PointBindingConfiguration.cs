using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Scada.Server.Modules.Points;

internal sealed class PointBindingConfiguration : IEntityTypeConfiguration<PointBinding>
{
    public void Configure(EntityTypeBuilder<PointBinding> entity)
    {
        entity.ToTable("scada_point_bindings", table => table.HasCheckConstraint("scada_point_bindings_address_check", "length(trim(address)) > 0"));
        entity.HasKey(item => item.PointId).HasName("scada_point_bindings_pkey");
        entity.Property(item => item.PointId).HasColumnName("point_id").ValueGeneratedNever()
            .HasComment("點位識別碼");
        entity.Property(item => item.Address).HasColumnName("address")
            .HasComment("位址字串");
        entity.HasOne<Point>().WithOne().HasForeignKey<PointBinding>(item => item.PointId)
            .OnDelete(DeleteBehavior.NoAction).HasConstraintName("scada_point_bindings_point_id_fkey");
        entity.ToTable(table => table.HasComment("點位綁定的位址字串"));
    }
}

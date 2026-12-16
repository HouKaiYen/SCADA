using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Scada.Server.Modules.Acquisition.Decoding;
using Scada.Server.Modules.Points;

namespace Scada.Server.Modules.Acquisition;

internal sealed class PointSampleConfiguration : IEntityTypeConfiguration<PointSample>
{
    public void Configure(EntityTypeBuilder<PointSample> entity)
    {
        entity.ToTable("scada_point_samples", table => table.HasCheckConstraint("scada_point_samples_quality_check",
            "(quality = 'good' AND value IS NOT NULL) OR (quality IN ('communicationLost', 'indeterminate') AND value IS NULL)"));
        entity.HasKey(item => new { item.PointId, item.SampledAt }).HasName("scada_point_samples_pkey");
        entity.Property(item => item.PointId).HasColumnName("point_id");
        entity.Property(item => item.SampledAt).HasColumnName("sampled_at");
        entity.Property(item => item.Value).HasColumnName("value");
        entity.Property(item => item.Quality).HasColumnName("quality");
        entity.HasOne<Point>().WithMany().HasForeignKey(item => item.PointId)
            .OnDelete(DeleteBehavior.NoAction).HasConstraintName("scada_point_samples_point_id_fkey");
    }
}

using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Scada.Server.Modules.Points;

namespace Scada.Server.Modules.Acquisition.Decoding;

internal sealed class PointDecodingConfigurationConfiguration : IEntityTypeConfiguration<PointDecodingConfiguration>
{
    public void Configure(EntityTypeBuilder<PointDecodingConfiguration> entity)
    {
        entity.ToTable("scada_point_decoding");
        entity.HasKey(item => item.PointId);
        entity.Property(item => item.PointId).HasColumnName("point_id").ValueGeneratedNever();
        entity.Property(item => item.Revision).HasColumnName("revision").IsConcurrencyToken();
        entity.Property(item => item.Definition).HasColumnName("definition").HasColumnType("jsonb");
        entity.HasOne<Point>().WithMany().HasForeignKey(item => item.PointId);
    }
}

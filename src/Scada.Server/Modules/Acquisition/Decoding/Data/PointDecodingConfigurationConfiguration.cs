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
        entity.Property(item => item.PointId).HasColumnName("point_id").ValueGeneratedNever()
            .HasComment("點位識別碼（解碼後的點位）");
        entity.Property(item => item.Revision).HasColumnName("revision").IsConcurrencyToken()
            .HasComment("修訂號，儲存時比對以偵測多人同時修改");
        entity.Property(item => item.Definition).HasColumnName("definition").HasColumnType("jsonb")
            .HasComment("解碼規則內容（模式、來源、格式、位元等）");
        entity.HasOne<Point>().WithMany().HasForeignKey(item => item.PointId);
        entity.ToTable(table => table.HasComment("點位解碼規則：由原始點位換算出此點位的值"));
    }
}

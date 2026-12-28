using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Scada.Server.Modules.Points;

internal sealed class PointDecodingConfigurationConfiguration : IEntityTypeConfiguration<PointDecodingConfiguration>
{
    public void Configure(EntityTypeBuilder<PointDecodingConfiguration> entity)
    {
        entity.ToTable("scada_point_decoding", table => table.HasComment("點位解碼規則：由原始點位換算出此點位的值"));
        entity.HasKey(item => item.PointId).HasName("pk_point_decoding");
        entity.Property(item => item.PointId).HasColumnName("point_id").ValueGeneratedNever()
            .HasComment("點位識別碼（解碼後的點位）");
        entity.Property(item => item.Revision).HasColumnName("revision").IsConcurrencyToken()
            .HasComment("修訂號，儲存時比對以偵測多人同時修改");
        entity.Property(item => item.Definition).HasColumnName("definition").HasColumnType("jsonb")
            .HasComment("解碼參數（模式、格式、字組順序、位元等）；來源位址另存 scada_point_decoding_sources");
        entity.HasOne<Point>().WithMany().HasForeignKey(item => item.PointId).HasConstraintName("fk_point_decoding_point");
        // 來源隨解碼設定一起讀寫與刪除（owned），被引用的原始點位不可刪除
        entity.OwnsMany(item => item.Sources, source =>
        {
            source.ToTable("scada_point_decoding_sources", table =>
            {
                table.HasComment("解碼規則讀取的來源位址；被引用的位址不可刪除");
                table.HasCheckConstraint("ck_point_decoding_sources_role", "role IN ('value', 'decimals', 'multiplier')");
                table.HasCheckConstraint("ck_point_decoding_sources_ordinal", "ordinal >= 0 AND (role = 'value' OR ordinal = 0)");
            });
            source.WithOwner().HasForeignKey("PointId").HasConstraintName("fk_point_decoding_sources_decoding");
            source.Property<Guid>("PointId").HasColumnName("point_id").HasComment("解碼後的點位識別碼");
            source.HasKey("PointId", nameof(PointDecodingSource.Role), nameof(PointDecodingSource.Ordinal))
                .HasName("pk_point_decoding_sources");
            source.Property(item => item.Role).HasColumnName("role").HasMaxLength(16)
                .HasComment("用途：value 數值或位元來源、decimals 小數位來源、multiplier 放大倍率來源");
            source.Property(item => item.Ordinal).HasColumnName("ordinal")
                .HasComment("同用途內的順序，0 起算；多暫存器與多位元組合依此排列");
            source.Property(item => item.SourcePointId).HasColumnName("source_point_id")
                .HasComment("來源原始點位識別碼（通訊位址）");
            source.HasOne<Point>().WithMany().HasForeignKey(item => item.SourcePointId)
                .OnDelete(DeleteBehavior.Restrict).HasConstraintName("fk_point_decoding_sources_source_point");
            source.HasIndex(item => item.SourcePointId).HasDatabaseName("ix_point_decoding_sources_source_point");
        });
    }
}

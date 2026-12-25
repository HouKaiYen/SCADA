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
            "(quality = 'good' AND value IS NOT NULL) OR (quality IN ('communicationLost', 'indeterminate', 'disabled') AND value IS NULL)"));
        entity.HasKey(item => new { item.PointId, item.SampledAt }).HasName("scada_point_samples_pkey");
        entity.Ignore(item => item.Bits);
        entity.Property(item => item.PointId).HasColumnName("point_id")
            .HasComment("點位識別碼");
        entity.Property(item => item.SampledAt).HasColumnName("sampled_at")
            .HasComment("取樣時間");
        entity.Property(item => item.Value).HasColumnName("value")
            .HasComment("取樣值；品質不是 good 時為空");
        entity.Property(item => item.Quality).HasColumnName("quality")
            .HasComment("資料品質：good 正常、communicationLost 通訊中斷、indeterminate 無法判定、disabled 已停用");
        entity.Property(item => item.CurrentOnly).HasColumnName("current_only").HasDefaultValue(false)
            .HasComment("僅供目前值：水電表未達儲存週期或變化門檻的讀值，下一筆寫入時刪除");
        entity.HasOne<Point>().WithMany().HasForeignKey(item => item.PointId)
            .OnDelete(DeleteBehavior.NoAction).HasConstraintName("scada_point_samples_point_id_fkey");
        entity.ToTable(table => table.HasComment("點位取樣歷史"));
    }
}

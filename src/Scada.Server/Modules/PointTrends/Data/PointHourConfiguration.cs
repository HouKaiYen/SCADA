using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Scada.Server.Modules.Points;

namespace Scada.Server.Modules.PointTrends;

internal sealed class PointHourConfiguration : IEntityTypeConfiguration<PointHour>
{
    public void Configure(EntityTypeBuilder<PointHour> entity)
    {
        entity.ToTable("scada_point_hours", table =>
        {
            table.HasComment("點位每小時統計，供月、年曲線與報表使用");
            table.HasCheckConstraint("scada_point_hours_values_check",
                "minimum <= maximum AND good_seconds > 0 AND good_seconds <= 3600");
        });
        entity.HasKey(item => new { item.PointId, item.HourAt }).HasName("scada_point_hours_pkey");
        entity.Property(item => item.PointId).HasColumnName("point_id").HasComment("點位識別碼");
        entity.Property(item => item.HourAt).HasColumnName("hour_at").HasComment("整點起始時間");
        entity.Property(item => item.Minimum).HasColumnName("minimum").HasComment("該小時最低值");
        entity.Property(item => item.Average).HasColumnName("average").HasComment("依各數值持續時間加權的平均值");
        entity.Property(item => item.Maximum).HasColumnName("maximum").HasComment("該小時最高值");
        entity.Property(item => item.GoodSeconds).HasColumnName("good_seconds").HasComment("該小時有有效讀值的秒數");
        entity.HasOne<Point>().WithMany().HasForeignKey(item => item.PointId)
            .OnDelete(DeleteBehavior.Cascade).HasConstraintName("scada_point_hours_point_id_fkey");
    }
}

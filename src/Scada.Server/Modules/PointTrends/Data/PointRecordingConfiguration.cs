using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Scada.Server.Modules.Points;

namespace Scada.Server.Modules.PointTrends;

internal sealed class PointRecordingConfiguration : IEntityTypeConfiguration<PointRecording>
{
    public void Configure(EntityTypeBuilder<PointRecording> entity)
    {
        entity.ToTable("scada_point_recordings", table =>
        {
            table.HasComment("點位實際持續記錄的時段；時段以外不可沿用前一筆讀值");
            table.HasCheckConstraint("scada_point_recordings_range_check", "recorded_until >= started_at");
        });
        entity.HasKey(item => new { item.PointId, item.StartedAt }).HasName("scada_point_recordings_pkey");
        entity.Property(item => item.PointId).HasColumnName("point_id").HasComment("點位識別碼");
        entity.Property(item => item.StartedAt).HasColumnName("started_at").HasComment("這一段開始記錄的時間");
        entity.Property(item => item.RecordedUntil).HasColumnName("recorded_until")
            .HasComment("最後一次確認仍在記錄的時間；停機、停止記錄後不再更新");
        entity.HasOne<Point>().WithMany().HasForeignKey(item => item.PointId)
            .OnDelete(DeleteBehavior.Cascade).HasConstraintName("scada_point_recordings_point_id_fkey");
    }
}

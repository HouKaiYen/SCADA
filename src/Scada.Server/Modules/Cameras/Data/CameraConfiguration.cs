using Scada.Server.Modules.Cameras.Streaming;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Scada.Server.Modules.Equipment;
using Scada.Server.Modules.Site;

namespace Scada.Server.Modules.Cameras;

internal sealed class CameraConfiguration : IEntityTypeConfiguration<Camera>
{
    public void Configure(EntityTypeBuilder<Camera> entity)
    {
        entity.ToTable("scada_cameras", table =>
        {
            table.HasComment("監視頁面上的攝影機");
            table.HasCheckConstraint("ck_cameras_name", "length(trim(name)) > 0");
            table.HasCheckConstraint("ck_cameras_number", "number > 0");
            table.HasCheckConstraint("ck_cameras_position", "x BETWEEN 0 AND 100 AND y BETWEEN 0 AND 100");
            table.HasCheckConstraint("ck_cameras_view",
                "bearing >= 0 AND bearing < 360 AND field_of_view BETWEEN 15 AND 150");
            table.HasCheckConstraint("ck_cameras_source", VideoSourceColumns.Constraint);
        });
        entity.HasKey(item => item.Id).HasName("pk_cameras");
        entity.Property(item => item.Id).HasColumnName("id").ValueGeneratedNever().HasComment("攝影機識別碼");
        entity.Property(item => item.PageId).HasColumnName("page_id").HasComment("所在頁面");
        entity.Property(item => item.Number).HasColumnName("number").HasComment("頁面內的編號");
        entity.Property(item => item.Name).HasColumnName("name").HasMaxLength(80).HasComment("名稱");
        entity.Property(item => item.X).HasColumnName("x").HasComment("圖面橫向位置（百分比）");
        entity.Property(item => item.Y).HasColumnName("y").HasComment("圖面縱向位置（百分比）");
        entity.Property(item => item.Bearing).HasColumnName("bearing").HasComment("朝向，0 度朝圖面上方、順時針");
        entity.Property(item => item.FieldOfView).HasColumnName("field_of_view").HasComment("水平視角（度）");
        entity.Property(item => item.Revision).HasColumnName("revision").IsConcurrencyToken().HasComment("修訂號，偵測多人同時修改");
        entity.ComplexProperty(item => item.Source, VideoSourceColumns.Configure);
        entity.HasIndex(item => new { item.PageId, item.Number }).IsUnique().HasDatabaseName("ux_cameras_page_number");
        // 監視子系統取消使用頁面時保留攝影機，頁面刪除才一併刪除
        entity.HasOne<SitePage>().WithMany().HasForeignKey(item => item.PageId)
            .OnDelete(DeleteBehavior.Cascade).HasConstraintName("fk_cameras_page");
    }
}

internal sealed class ElevatorCameraConfiguration : IEntityTypeConfiguration<ElevatorCamera>
{
    public void Configure(EntityTypeBuilder<ElevatorCamera> entity)
    {
        entity.ToTable("scada_elevator_cameras", table =>
        {
            table.HasComment("電梯的車廂監視器");
            table.HasCheckConstraint("ck_elevator_cameras_source", VideoSourceColumns.Constraint);
        });
        entity.HasKey(item => item.EquipmentId).HasName("pk_elevator_cameras");
        entity.Property(item => item.EquipmentId).HasColumnName("equipment_id").ValueGeneratedNever().HasComment("電梯的設備識別碼");
        entity.Property(item => item.Revision).HasColumnName("revision").IsConcurrencyToken().HasComment("修訂號，偵測多人同時修改");
        entity.ComplexProperty(item => item.Source, VideoSourceColumns.Configure);
        entity.HasOne<EquipmentItem>().WithOne().HasForeignKey<ElevatorCamera>(item => item.EquipmentId)
            .OnDelete(DeleteBehavior.Cascade).HasConstraintName("fk_elevator_cameras_equipment");
    }
}

internal static class VideoSourceColumns
{
    public const string Constraint = "url IS NOT NULL OR (username IS NULL AND protected_password IS NULL)";

    public static void Configure(ComplexPropertyBuilder<VideoSource> source)
    {
        source.Property(item => item.Url).HasColumnName("url").HasMaxLength(VideoSource.MaxUrl)
            .HasComment("影像連結，不含帳號密碼；空值為尚未設定");
        source.Property(item => item.Username).HasColumnName("username").HasMaxLength(VideoSource.MaxUsername)
            .HasComment("影像來源帳號");
        source.Property(item => item.ProtectedPassword).HasColumnName("protected_password")
            .HasComment("加密後的影像來源密碼");
    }
}

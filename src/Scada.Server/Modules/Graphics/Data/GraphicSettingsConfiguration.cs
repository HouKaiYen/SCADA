using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Scada.Server.Modules.Site;

namespace Scada.Server.Modules.Graphics;

internal sealed class GraphicSettingsConfiguration : IEntityTypeConfiguration<GraphicSettings>
{
    public void Configure(EntityTypeBuilder<GraphicSettings> entity)
    {
        entity.ToTable("scada_graphic_settings", table =>
        {
            table.HasComment("子系統的圖控設定；沒有資料列時使用預設值");
            table.HasCheckConstraint("ck_graphic_settings_marker_size", "marker_size BETWEEN 20 AND 200");
        });
        entity.HasKey(item => item.SubsystemId).HasName("pk_graphic_settings");
        entity.Property(item => item.SubsystemId).HasColumnName("subsystem_id").HasMaxLength(32).HasComment("子系統代碼");
        entity.Property(item => item.MarkerSize).HasColumnName("marker_size").HasComment("標記基準大小（像素），套用到該子系統所有頁面");
        entity.Property(item => item.ShowLabels).HasColumnName("show_labels").HasComment("標記下方是否顯示設備名稱");
        entity.Property(item => item.Revision).HasColumnName("revision").IsConcurrencyToken()
            .HasComment("修訂號，儲存時比對以偵測多人同時修改");
        entity.HasOne<SiteSubsystem>().WithMany().HasForeignKey(item => item.SubsystemId)
            .OnDelete(DeleteBehavior.Cascade).HasConstraintName("fk_graphic_settings_subsystem");
    }
}

using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Scada.Server.Modules.Graphics;

internal sealed class GraphicPageConfiguration : IEntityTypeConfiguration<GraphicPage>
{
    public void Configure(EntityTypeBuilder<GraphicPage> entity)
    {
        entity.ToTable("scada_graphic_pages");
        entity.HasKey(page => page.Slug);
        entity.Property(page => page.Slug).HasColumnName("slug").HasMaxLength(64)
            .HasComment("頁面代碼，例如 {子系統}-{頁面}");
        entity.Property(page => page.Title).HasColumnName("title").HasMaxLength(160)
            .HasComment("頁面標題");
        entity.Property(page => page.Version).HasColumnName("version").IsConcurrencyToken()
            .HasComment("版本，儲存時比對以偵測多人同時修改");
        entity.Property(page => page.Layout).HasColumnName("layout").HasColumnType("jsonb")
            .HasComment("版面內容：舊圖控為點位標記陣列；子系統頁面為 {positions 設備位置, lights 燈具}");
        entity.Property(page => page.MediaType).HasColumnName("media_type").HasMaxLength(32)
            .HasComment("背景圖檔格式，例如 image/png；子系統頁面沒有背景");
        entity.Property(page => page.Background).HasColumnName("background")
            .HasComment("背景圖檔內容；子系統頁面沒有背景，平面圖取自案場配置");
        entity.ToTable(table => table.HasComment("圖控頁面"));
    }
}

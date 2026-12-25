using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Scada.Server.Modules.Site;

namespace Scada.Server.Modules.Graphics;

internal sealed class GraphicPageConfiguration : IEntityTypeConfiguration<GraphicPage>
{
    public void Configure(EntityTypeBuilder<GraphicPage> entity)
    {
        entity.ToTable("scada_graphic_pages", table => table.HasComment("子系統頁面的圖控版面"));
        entity.HasKey(page => new { page.SubsystemId, page.PageId }).HasName("pk_graphic_pages");
        entity.Property(page => page.SubsystemId).HasColumnName("subsystem_id").HasMaxLength(32).HasComment("子系統代碼");
        entity.Property(page => page.PageId).HasColumnName("page_id").HasComment("頁面識別碼");
        entity.Property(page => page.Version).HasColumnName("version").IsConcurrencyToken()
            .HasComment("版本，儲存時比對以偵測多人同時修改");
        entity.Property(page => page.Layout).HasColumnName("layout").HasColumnType("jsonb")
            .HasComment("版面內容：平面圖頁為 {lights 燈具}（設備與點位位置另存標記表），點位總表為 {sections 分區與格子}");
        // 子系統取消使用頁面時版面一併刪除；反向不影響任何案場資料
        entity.HasOne<SiteSubsystemPage>().WithMany().HasForeignKey(page => new { page.SubsystemId, page.PageId })
            .OnDelete(DeleteBehavior.Cascade).HasConstraintName("fk_graphic_pages_subsystem_page");
    }
}

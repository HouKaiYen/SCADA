using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Scada.Server.Modules.Site;

internal sealed class SitePageConfiguration : IEntityTypeConfiguration<SitePage>
{
    public void Configure(EntityTypeBuilder<SitePage> entity)
    {
        entity.ToTable("site_pages", table =>
        {
            table.HasComment("案場頁面：樓層、棟別樓層、機房或系統圖，全案場共用一份清單");
            table.HasCheckConstraint("ck_site_pages_name", "length(trim(name)) > 0");
        });
        entity.HasKey(page => page.Id).HasName("pk_site_pages");
        entity.Property(page => page.Id).HasColumnName("id").ValueGeneratedNever().HasComment("頁面識別碼");
        entity.Property(page => page.Name).HasColumnName("name").HasMaxLength(64).HasComment("頁面名稱，忽略大小寫不可重複");
        entity.Property(page => page.SortOrder).HasColumnName("sort_order").HasComment("清單順序，由下到上，0 為最下方");
        // ux_site_pages_name（lower(name) 唯一）為運算式索引，EF Core 無法描述，於遷移以 SQL 建立
    }
}

using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Scada.Server.Modules.Site;

internal sealed class SitePageConfiguration : IEntityTypeConfiguration<SitePage>
{
    public void Configure(EntityTypeBuilder<SitePage> entity)
    {
        entity.ToTable("scada_site_pages", table =>
        {
            table.HasComment("案場頁面：樓層、棟別樓層、機房或系統圖，全案場共用一份清單");
            table.HasCheckConstraint("ck_site_pages_name", "length(trim(name)) > 0");
            table.HasCheckConstraint("ck_site_pages_kind", "kind IN ('plan', 'board')");
            table.HasCheckConstraint("ck_site_pages_board_plan", "kind <> 'board' OR plan_id IS NULL");
        });
        entity.HasKey(page => page.Id).HasName("pk_site_pages");
        entity.Property(page => page.Id).HasColumnName("id").ValueGeneratedNever().HasComment("頁面識別碼");
        entity.Property(page => page.Name).HasColumnName("name").HasMaxLength(64).HasComment("頁面名稱，忽略大小寫不可重複");
        entity.Property(page => page.SortOrder).HasColumnName("sort_order").HasComment("清單順序，由下到上，0 為最下方");
        entity.Property(page => page.PlanId).HasColumnName("plan_id").HasComment("頁面使用的平面圖，沒有圖面時為空");
        entity.Property(page => page.Kind).HasColumnName("kind").HasMaxLength(8).HasDefaultValue(SitePage.Plan)
            .HasComment("頁面類型：plan 平面圖、board 點位總表；建立後不可變更");
        entity.HasOne<SitePlan>().WithMany().HasForeignKey(page => page.PlanId)
            .OnDelete(DeleteBehavior.Restrict).HasConstraintName("fk_site_pages_plan");
        entity.HasIndex(page => page.PlanId).HasDatabaseName("ix_site_pages_plan");
        // ux_site_pages_name（lower(name) 唯一）為運算式索引，EF Core 無法描述，於遷移以 SQL 建立
    }
}

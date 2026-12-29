using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Scada.Server.Modules.Site;

internal sealed class SiteSubsystemPageConfiguration : IEntityTypeConfiguration<SiteSubsystemPage>
{
    public void Configure(EntityTypeBuilder<SiteSubsystemPage> entity)
    {
        entity.ToTable("scada_site_subsystem_pages", table => table.HasComment("子系統使用哪些頁面（子系統與頁面的勾選矩陣）"));
        entity.HasKey(item => new { item.SubsystemId, item.PageId }).HasName("pk_site_subsystem_pages");
        entity.Property(item => item.SubsystemId).HasColumnName("subsystem_id").HasMaxLength(32).HasComment("子系統代碼");
        entity.Property(item => item.PageId).HasColumnName("page_id").HasComment("頁面識別碼");
        entity.HasOne<SiteSubsystem>().WithMany().HasForeignKey(item => item.SubsystemId)
            .OnDelete(DeleteBehavior.Cascade).HasConstraintName("fk_site_subsystem_pages_subsystem");
        entity.HasOne<SitePage>().WithMany().HasForeignKey(item => item.PageId)
            .OnDelete(DeleteBehavior.Restrict).HasConstraintName("fk_site_subsystem_pages_page");
        entity.HasIndex(item => item.PageId).HasDatabaseName("ix_site_subsystem_pages_page");
    }
}

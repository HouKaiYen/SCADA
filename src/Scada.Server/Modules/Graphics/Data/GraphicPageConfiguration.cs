using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Scada.Server.Modules.Graphics;

internal sealed class GraphicPageConfiguration : IEntityTypeConfiguration<GraphicPage>
{
    public void Configure(EntityTypeBuilder<GraphicPage> entity)
    {
        entity.ToTable("scada_graphic_pages");
        entity.HasKey(page => page.Slug);
        entity.Property(page => page.Slug).HasColumnName("slug").HasMaxLength(64);
        entity.Property(page => page.Title).HasColumnName("title").HasMaxLength(160);
        entity.Property(page => page.Version).HasColumnName("version").IsConcurrencyToken();
        entity.Property(page => page.Layout).HasColumnName("layout").HasColumnType("jsonb");
        entity.Property(page => page.MediaType).HasColumnName("media_type").HasMaxLength(32);
        entity.Property(page => page.Background).HasColumnName("background");
    }
}

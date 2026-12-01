using Microsoft.EntityFrameworkCore;

namespace Scada.Server.Modules.Graphics;

internal sealed class GraphicPage
{
    public required string Slug { get; init; }
    public required string Title { get; set; }
    public int Version { get; set; }
    public required string Layout { get; set; }
    public required string MediaType { get; set; }
    public required byte[] Background { get; set; }

    public static void Configure(ModelBuilder model) =>
        model.Entity<GraphicPage>(entity =>
        {
            entity.ToTable("scada_graphic_pages");
            entity.HasKey(page => page.Slug);
            entity.Property(page => page.Slug).HasColumnName("slug").HasMaxLength(64);
            entity.Property(page => page.Title).HasColumnName("title").HasMaxLength(160);
            entity.Property(page => page.Version).HasColumnName("version").IsConcurrencyToken();
            entity.Property(page => page.Layout).HasColumnName("layout").HasColumnType("jsonb");
            entity.Property(page => page.MediaType).HasColumnName("media_type").HasMaxLength(32);
            entity.Property(page => page.Background).HasColumnName("background");
        });
}

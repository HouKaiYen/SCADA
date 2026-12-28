using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Scada.Server.Modules.Site;

internal sealed class SiteInternalNetworkConfiguration : IEntityTypeConfiguration<SiteInternalNetwork>
{
    public void Configure(EntityTypeBuilder<SiteInternalNetwork> entity)
    {
        entity.ToTable("scada_site_internal_networks", table =>
            table.HasComment("免登入查看的內部網段與排除位址；沒有任何未排除的網段時所有人都要登入"));
        entity.HasKey(item => item.Network).HasName("pk_site_internal_networks");
        entity.Property(item => item.Network).HasColumnName("network").HasMaxLength(18)
            .HasComment("IPv4 網段（網路位址/前綴，/8 到 /32）");
        entity.Property(item => item.Excluded).HasColumnName("excluded")
            .HasComment("是否為排除位址（例如路由器）；排除優先於內部網段");
        entity.Property(item => item.Description).HasColumnName("description").HasMaxLength(128)
            .HasComment("說明");
    }
}

using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Scada.Server.Modules.Accounts.Roles;

internal sealed class RoleGrantConfiguration : IEntityTypeConfiguration<RoleGrant>
{
    public void Configure(EntityTypeBuilder<RoleGrant> grant)
    {
        grant.ToTable("scada_role_grants");
        grant.HasKey(item => new { item.RoleId, item.ResourceType, item.ResourceId, item.Action });
        grant.Property(item => item.RoleId).HasColumnName("role_id").HasMaxLength(64)
            .HasComment("角色代碼");
        grant.Property(item => item.ResourceType).HasColumnName("resource_type").HasMaxLength(64)
            .HasComment("資源類型，例如 manual-control");
        grant.Property(item => item.ResourceId).HasColumnName("resource_id").HasMaxLength(128)
            .HasComment("資源識別碼，例如設備 ID");
        grant.Property(item => item.Action).HasColumnName("action").HasMaxLength(64)
            .HasComment("允許的動作");
        grant.HasOne<AccessRole>().WithMany().HasForeignKey(item => item.RoleId);
        grant.ToTable(table => table.HasComment("角色權限：角色對某資源可執行的動作"));
    }
}

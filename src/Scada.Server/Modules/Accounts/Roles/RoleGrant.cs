using Microsoft.EntityFrameworkCore;

namespace Scada.Server.Modules.Accounts.Roles;

internal sealed record RoleGrant(string RoleId, string ResourceType, string ResourceId, string Action)
{
    internal static void Configure(ModelBuilder model)
    {
        model.Entity<RoleGrant>(grant =>
        {
            grant.ToTable("scada_role_grants");
            grant.HasKey(item => new { item.RoleId, item.ResourceType, item.ResourceId, item.Action });
            grant.Property(item => item.RoleId).HasColumnName("role_id").HasMaxLength(64);
            grant.Property(item => item.ResourceType).HasColumnName("resource_type").HasMaxLength(64);
            grant.Property(item => item.ResourceId).HasColumnName("resource_id").HasMaxLength(128);
            grant.Property(item => item.Action).HasColumnName("action").HasMaxLength(64);
            grant.HasOne<AccessRole>().WithMany().HasForeignKey(item => item.RoleId);
        });
    }
}

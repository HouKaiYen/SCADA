using Microsoft.EntityFrameworkCore;

namespace Scada.Server.Modules.Accounts.Roles;

internal sealed class AccessRole
{
    public required string Id { get; init; }
    public required string Name { get; set; }
    public bool IsBuiltIn { get; init; }

    internal static void Configure(ModelBuilder model)
    {
        model.Entity<AccessRole>(role =>
        {
            role.ToTable("scada_roles");
            role.HasKey(item => item.Id);
            role.Property(item => item.Id).HasColumnName("id").HasMaxLength(64);
            role.Property(item => item.Name).HasColumnName("name").HasMaxLength(160);
            role.Property(item => item.IsBuiltIn).HasColumnName("is_built_in");
            role.HasData(
                new AccessRole { Id = AccountsModule.Administrator, Name = "管理員", IsBuiltIn = true },
                new AccessRole { Id = "engineer", Name = "工程人員", IsBuiltIn = true },
                new AccessRole { Id = "operator", Name = "操作員", IsBuiltIn = true },
                new AccessRole { Id = "viewer", Name = "唯讀", IsBuiltIn = true });
        });
    }
}

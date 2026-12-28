using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Scada.Server.Modules.Accounts.Roles;

internal sealed class AccessRoleConfiguration : IEntityTypeConfiguration<AccessRole>
{
    public void Configure(EntityTypeBuilder<AccessRole> role)
    {
        role.ToTable("scada_roles");
        role.HasKey(item => item.Id).HasName("pk_roles");
        role.Property(item => item.Id).HasColumnName("id").HasMaxLength(64)
            .HasComment("角色代碼");
        role.Property(item => item.Name).HasColumnName("name").HasMaxLength(160)
            .HasComment("角色名稱");
        role.Property(item => item.IsBuiltIn).HasColumnName("is_built_in")
            .HasComment("是否為系統內建角色（不可刪除）");
        role.HasData(
            new AccessRole { Id = AccountsModule.Administrator, Name = "管理員", IsBuiltIn = true },
            new AccessRole { Id = "engineer", Name = "工程人員", IsBuiltIn = true },
            new AccessRole { Id = "operator", Name = "操作員", IsBuiltIn = true },
            new AccessRole { Id = "viewer", Name = "唯讀", IsBuiltIn = true });
        role.ToTable(table => table.HasComment("角色"));
    }
}

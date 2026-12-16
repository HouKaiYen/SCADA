using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Scada.Server.Modules.Accounts.Roles;

namespace Scada.Server.Modules.Accounts;

internal sealed class AccountConfiguration : IEntityTypeConfiguration<Account>
{
    public void Configure(EntityTypeBuilder<Account> account)
    {
        account.ToTable("scada_accounts");
        account.HasKey(item => item.Username).HasName("scada_accounts_pkey");
        account.Property(item => item.Username).HasColumnName("username");
        account.Property(item => item.PasswordHash).HasColumnName("password_hash");
        account.Property(item => item.Role).HasColumnName("role");
        account.HasOne<AccessRole>().WithMany().HasForeignKey(item => item.Role).OnDelete(DeleteBehavior.Restrict);
        account.HasIndex(item => item.Role);
        account.Property(item => item.PasswordChangeRequired).HasColumnName("password_change_required")
            .HasDefaultValue(false);
    }
}

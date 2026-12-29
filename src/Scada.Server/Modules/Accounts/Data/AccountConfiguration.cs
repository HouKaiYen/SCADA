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
        account.Property(item => item.Username).HasColumnName("username")
            .HasComment("帳號名稱");
        account.Property(item => item.PasswordHash).HasColumnName("password_hash")
            .HasComment("密碼雜湊值：PBKDF2-SHA512，同一串內含格式版本、計算次數與每筆隨機鹽，不存明碼");
        account.Property(item => item.Role).HasColumnName("role")
            .HasComment("角色代碼");
        account.HasOne<AccessRole>().WithMany().HasForeignKey(item => item.Role).OnDelete(DeleteBehavior.Restrict)
            .HasConstraintName("fk_accounts_role");
        account.HasIndex(item => item.Role).HasDatabaseName("ix_accounts_role");
        account.Property(item => item.PasswordChangeRequired).HasColumnName("password_change_required")
            .HasDefaultValue(false)
            .HasComment("下次登入是否必須變更密碼");
        account.ToTable(table => table.HasComment("登入帳號"));
    }
}

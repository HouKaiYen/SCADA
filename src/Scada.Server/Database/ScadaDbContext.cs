using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Conventions;
using Scada.Server.Modules.Accounts;

namespace Scada.Server.Database;

/// <summary>實體與對應設定放在各模組的 Data/，以 IEntityTypeConfiguration 自動套用。</summary>
internal sealed class ScadaDbContext(DbContextOptions<ScadaDbContext> options) : DbContext(options)
{
    public DbSet<Account> Accounts => Set<Account>();

    protected override void ConfigureConventions(ModelConfigurationBuilder configurationBuilder) =>
        configurationBuilder.Conventions.Remove<ForeignKeyIndexConvention>();

    protected override void OnModelCreating(ModelBuilder modelBuilder) =>
        modelBuilder.ApplyConfigurationsFromAssembly(typeof(ScadaDbContext).Assembly);
}

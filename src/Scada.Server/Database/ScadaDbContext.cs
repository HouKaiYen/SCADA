using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Conventions;
using Scada.Server.Modules.Acquisition;
using Scada.Server.Modules.Acquisition.Bacnet;
using Scada.Server.Modules.Acquisition.Modbus;
using Scada.Server.Modules.Alarms;
using Scada.Server.Modules.Audit;
using Scada.Server.Modules.EquipmentControl;
using Scada.Server.Modules.Energy;
using Scada.Server.Modules.Graphics;
using Scada.Server.Modules.Points;
using Scada.Server.Modules.Reliability;
using Scada.Server.Modules.EquipmentControl.Interlocks;
using Scada.Server.Modules.EquipmentControl.Schedules;
using Scada.Server.Modules.Accounts.Roles;

namespace Scada.Server.Database;

internal sealed class ScadaDbContext(DbContextOptions<ScadaDbContext> options) : DbContext(options)
{
    public DbSet<Account> Accounts => Set<Account>();

    protected override void ConfigureConventions(ModelConfigurationBuilder configurationBuilder) =>
        configurationBuilder.Conventions.Remove(typeof(ForeignKeyIndexConvention));

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        EquipmentData.Configure(modelBuilder);
        PointBindingChange.Configure(modelBuilder);
        AcquisitionData.Configure(modelBuilder);
        BacnetData.Configure(modelBuilder);
        ModbusData.Configure(modelBuilder);
        AlarmData.Configure(modelBuilder);
        AuditEvent.Configure(modelBuilder);
        EquipmentControlAudit.Configure(modelBuilder);
        EquipmentScheduleRun.Configure(modelBuilder);
        ManagedSchedule.Configure(modelBuilder);
        EquipmentInterlockRule.Configure(modelBuilder);
        DemandSimulationRun.Configure(modelBuilder);
        GraphicPage.Configure(modelBuilder);
        ReliabilityBinding.Configure(modelBuilder);
        AccessRole.Configure(modelBuilder);
        RoleGrant.Configure(modelBuilder);
        modelBuilder.Entity<Account>(account =>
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
        });
    }

    internal sealed class Account
    {
        public required string Username { get; init; }
        public required string PasswordHash { get; init; }
        public required string Role { get; init; }
        public bool PasswordChangeRequired { get; init; }
    }
}

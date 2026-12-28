using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Scada.Server.Modules.Accounts.Roles;

internal sealed class RoleSubsystemGrantConfiguration : IEntityTypeConfiguration<RoleSubsystemGrant>
{
    public void Configure(EntityTypeBuilder<RoleSubsystemGrant> grant)
    {
        grant.ToTable("scada_role_subsystem_grants", table =>
        {
            table.HasComment("角色在子系統被授權的動作；勾選子系統即涵蓋其全部設備與頁面，含之後新增的");
            table.HasCheckConstraint("ck_role_subsystem_grants_action", $"action IN ({RoleActions.SqlList(RoleActions.Subsystem)})");
        });
        grant.HasKey(item => new { item.RoleId, item.SubsystemId, item.Action }).HasName("pk_role_subsystem_grants");
        grant.Property(item => item.RoleId).HasColumnName("role_id").HasMaxLength(64).HasComment("角色代碼");
        grant.Property(item => item.SubsystemId).HasColumnName("subsystem_id").HasMaxLength(32)
            .HasComment("子系統代碼，合法清單由伺服器常數定義");
        grant.Property(item => item.Action).HasColumnName("action").HasMaxLength(32)
            .HasComment("動作：view、scheduleTime、scheduleTargets、schedulePublish、controlStart、controlStop、controlSetpoint");
        grant.HasOne<AccessRole>().WithMany().HasForeignKey(item => item.RoleId).OnDelete(DeleteBehavior.Cascade)
            .HasConstraintName("fk_role_subsystem_grants_role");
    }
}

internal sealed class RoleEquipmentExceptionConfiguration : IEntityTypeConfiguration<RoleEquipmentException>
{
    public void Configure(EntityTypeBuilder<RoleEquipmentException> exception)
    {
        exception.ToTable("scada_role_equipment_exceptions",
            table => table.HasComment("角色對單一設備的例外：有列時該設備的排程與控制改依例外動作，不沿用子系統授權"));
        exception.HasKey(item => new { item.RoleId, item.EquipmentId }).HasName("pk_role_equipment_exceptions");
        exception.Property(item => item.RoleId).HasColumnName("role_id").HasMaxLength(64).HasComment("角色代碼");
        exception.Property(item => item.EquipmentId).HasColumnName("equipment_id").HasComment("設備識別碼");
        exception.HasOne<AccessRole>().WithMany().HasForeignKey(item => item.RoleId).OnDelete(DeleteBehavior.Cascade)
            .HasConstraintName("fk_role_equipment_exceptions_role");
    }
}

internal sealed class RoleEquipmentExceptionActionConfiguration : IEntityTypeConfiguration<RoleEquipmentExceptionAction>
{
    public void Configure(EntityTypeBuilder<RoleEquipmentExceptionAction> action)
    {
        action.ToTable("scada_role_equipment_exception_actions", table =>
        {
            table.HasComment("設備例外允許的動作；沒有列代表該設備排程與控制全部排除");
            table.HasCheckConstraint("ck_role_equipment_exception_actions_action", $"action IN ({RoleActions.SqlList(RoleActions.Device)})");
        });
        action.HasKey(item => new { item.RoleId, item.EquipmentId, item.Action }).HasName("pk_role_equipment_exception_actions");
        action.Property(item => item.RoleId).HasColumnName("role_id").HasMaxLength(64).HasComment("角色代碼");
        action.Property(item => item.EquipmentId).HasColumnName("equipment_id").HasComment("設備識別碼");
        action.Property(item => item.Action).HasColumnName("action").HasMaxLength(32)
            .HasComment("允許的排程或控制動作：scheduleTime、scheduleTargets、schedulePublish、controlStart、controlStop、controlSetpoint");
        action.HasOne<RoleEquipmentException>().WithMany().HasForeignKey(item => new { item.RoleId, item.EquipmentId })
            .OnDelete(DeleteBehavior.Cascade).HasConstraintName("fk_role_equipment_exception_actions_exception");
    }
}

internal sealed class RoleSwitchConfiguration : IEntityTypeConfiguration<RoleSwitch>
{
    public void Configure(EntityTypeBuilder<RoleSwitch> roleSwitch)
    {
        roleSwitch.ToTable("scada_role_switches", table =>
        {
            table.HasComment("角色的全案場開關權限（開關連動、開關需量卸載連動），不屬於任何子系統");
            table.HasCheckConstraint("ck_role_switches_switch", $"switch IN ({RoleActions.SqlList(RoleActions.Switches)})");
        });
        roleSwitch.HasKey(item => new { item.RoleId, item.Switch }).HasName("pk_role_switches");
        roleSwitch.Property(item => item.RoleId).HasColumnName("role_id").HasMaxLength(64).HasComment("角色代碼");
        roleSwitch.Property(item => item.Switch).HasColumnName("switch").HasMaxLength(32)
            .HasComment("開關：automationSwitch（開關連動，含連動總開關）、loadSheddingSwitch（開關需量卸載連動）");
        roleSwitch.HasOne<AccessRole>().WithMany().HasForeignKey(item => item.RoleId).OnDelete(DeleteBehavior.Cascade)
            .HasConstraintName("fk_role_switches_role");
    }
}

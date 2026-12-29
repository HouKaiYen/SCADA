using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Scada.Server.Modules.Accounts.Roles;

namespace Scada.Server.Modules.Equipment;

/// <summary>角色設備例外指向設備的外鍵；帳號模組在下層，由設備端宣告。</summary>
internal sealed class RoleExceptionEquipmentConfiguration : IEntityTypeConfiguration<RoleEquipmentException>
{
    public void Configure(EntityTypeBuilder<RoleEquipmentException> exception) =>
        exception.HasOne<EquipmentItem>().WithMany().HasForeignKey(item => item.EquipmentId).OnDelete(DeleteBehavior.Cascade)
            .HasConstraintName("fk_role_equipment_exceptions_equipment");
}

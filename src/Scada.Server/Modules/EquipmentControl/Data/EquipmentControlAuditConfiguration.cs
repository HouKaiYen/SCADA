using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Scada.Server.Modules.EquipmentControl;

internal sealed class EquipmentControlAuditConfiguration : IEntityTypeConfiguration<EquipmentControlAudit>
{
    public void Configure(EntityTypeBuilder<EquipmentControlAudit> entry)
    {
        entry.ToTable("scada_equipment_control_audit");
        entry.HasKey(item => item.Id);
    }
}

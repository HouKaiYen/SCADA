using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Scada.Server.Modules.EquipmentControl.Interlocks;

internal sealed class EquipmentInterlockRuleConfiguration : IEntityTypeConfiguration<EquipmentInterlockRule>
{
    public void Configure(EntityTypeBuilder<EquipmentInterlockRule> rules)
    {
        rules.ToTable("scada_equipment_interlock_rules");
        rules.HasKey(rule => rule.Id);
        rules.Property(rule => rule.Revision).IsConcurrencyToken();
        rules.Property(rule => rule.DefinitionJson).HasColumnType("jsonb");
    }
}

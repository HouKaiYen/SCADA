using Microsoft.EntityFrameworkCore;
using System.Text.Json;

namespace Scada.Server.Modules.EquipmentControl.Interlocks;

internal sealed class EquipmentInterlockRule
{
    public Guid Id { get; init; }
    public int Revision { get; set; }
    public bool Enabled { get; set; }
    public bool WasTrue { get; set; }
    public required string DefinitionJson { get; set; }

    public InterlockDefinition ReadDefinition() => JsonSerializer.Deserialize<InterlockDefinition>(DefinitionJson)!;

    public static void Configure(ModelBuilder model) => model.Entity<EquipmentInterlockRule>(rules =>
    {
        rules.ToTable("scada_equipment_interlock_rules");
        rules.HasKey(rule => rule.Id);
        rules.Property(rule => rule.Revision).IsConcurrencyToken();
        rules.Property(rule => rule.DefinitionJson).HasColumnType("jsonb");
    });
}

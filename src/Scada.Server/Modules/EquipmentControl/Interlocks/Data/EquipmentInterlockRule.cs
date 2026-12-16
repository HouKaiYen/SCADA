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
}

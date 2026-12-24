using System.Text.Json;

namespace Scada.Server.Modules.EquipmentControl.Interlocks;

internal sealed class EquipmentInterlockRule
{
    public Guid Id { get; init; }
    public int Revision { get; set; }
    public bool Enabled { get; set; }
    public required string Name { get; set; }
    public required string DefinitionJson { get; set; }
    public string? RuntimeStateJson { get; set; }
    public DateTimeOffset? LastTriggeredAt { get; set; }
    /// <summary>震盪保護自動暫停的原因；重新啟用時清除。</summary>
    public string? PausedReason { get; set; }

    public InterlockDefinition ReadDefinition() => JsonSerializer.Deserialize<InterlockDefinition>(DefinitionJson)!;

    /// <summary>節點圖；舊版定義讀取時轉換。</summary>
    public RuleGraph ReadGraph() => RuleDefinition.Read(DefinitionJson);
}

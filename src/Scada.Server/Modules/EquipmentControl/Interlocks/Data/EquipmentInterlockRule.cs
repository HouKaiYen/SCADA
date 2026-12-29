using Scada.Server.Modules.EquipmentControl.Interlocks.Rules;

namespace Scada.Server.Modules.EquipmentControl.Interlocks;

internal sealed class EquipmentInterlockRule
{
    public Guid Id { get; init; }
    public int Revision { get; set; }
    public bool Enabled { get; set; }
    public required string Name { get; set; }
    /// <summary>執行版本：發布、啟用與停用時遞增，背景工作據此重新取得起始狀態；只改草稿不變。</summary>
    public int RunVersion { get; set; }
    /// <summary>已發布的節點圖；尚未發布為 null。</summary>
    public string? DefinitionJson { get; set; }
    public string? DraftJson { get; set; }
    public string? RuntimeStateJson { get; set; }
    public DateTimeOffset? LastTriggeredAt { get; set; }
    /// <summary>震盪保護自動暫停的原因；重新啟用時清除。</summary>
    public string? PausedReason { get; set; }

    /// <summary>已發布的節點圖；舊版定義讀取時轉換。</summary>
    public RuleGraph ReadGraph() => RuleDefinition.Read(DefinitionJson!);
}

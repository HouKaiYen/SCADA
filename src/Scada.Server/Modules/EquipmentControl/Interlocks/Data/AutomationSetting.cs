namespace Scada.Server.Modules.EquipmentControl.Interlocks;

/// <summary>全案場的連動設定，只有一列。</summary>
internal sealed class AutomationSetting
{
    public int Id { get; init; } = 1;
    public bool Paused { get; set; }
    public string? UpdatedBy { get; set; }
    public DateTimeOffset? UpdatedAt { get; set; }
}

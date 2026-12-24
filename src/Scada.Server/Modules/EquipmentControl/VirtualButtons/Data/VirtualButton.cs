namespace Scada.Server.Modules.EquipmentControl.VirtualButtons;

/// <summary>按鍵類型與顯示範圍的保存值。</summary>
internal static class VirtualButtonKinds
{
    public const string Button = "button", Switch = "switch";
    public const string PageScope = "page", SubsystemScope = "subsystem";
}

/// <summary>圖控上的虛擬按鍵：連動的輸入，也是連動與排程可操作的對象。</summary>
internal sealed class VirtualButton
{
    public Guid Id { get; init; }
    public int Revision { get; set; }
    public required string Name { get; set; }
    public required string Kind { get; set; }
    public required string SubsystemId { get; set; }
    public required string Scope { get; set; }
    /// <summary>只有「只在某一頁」的按鍵有頁面。</summary>
    public Guid? PageId { get; set; }
}

/// <summary>開關型按鍵最後一次切換的狀態；沒有資料列代表關。</summary>
internal sealed class VirtualButtonState
{
    public Guid ButtonId { get; init; }
    public bool On { get; set; }
    public required string ChangedBy { get; set; }
    public DateTimeOffset ChangedAt { get; set; }
}

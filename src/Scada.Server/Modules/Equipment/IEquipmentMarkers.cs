namespace Scada.Server.Modules.Equipment;

/// <summary>設備或點位不再出現在頁面時移除版面上的標記（由圖控模組實作）；由呼叫端儲存。</summary>
internal interface IEquipmentMarkers
{
    Task RemoveAsync(EquipmentPlacement[] removed, CancellationToken token);
    Task RemoveAsync(PointPlacement[] removed, CancellationToken token);
}

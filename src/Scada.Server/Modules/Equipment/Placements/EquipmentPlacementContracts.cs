namespace Scada.Server.Modules.Equipment.Placements;

/// <summary>另外出現的一個平面圖頁。</summary>
internal sealed record PagePlacement(string? SubsystemId, Guid? PageId);

/// <summary>整份取代設備或點位另外出現的平面圖頁。</summary>
internal sealed record PlacementsInput(PagePlacement?[]? Placements);

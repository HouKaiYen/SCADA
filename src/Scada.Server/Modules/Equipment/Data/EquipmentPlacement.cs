namespace Scada.Server.Modules.Equipment;

/// <summary>設備另外出現的平面圖頁；所在頁面不記在這裡。</summary>
internal sealed record EquipmentPlacement(Guid EquipmentId, string SubsystemId, Guid PageId);

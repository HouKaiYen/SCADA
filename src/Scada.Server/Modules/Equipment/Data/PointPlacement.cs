namespace Scada.Server.Modules.Equipment;

/// <summary>單一設備點位另外出現的平面圖頁。</summary>
internal sealed record PointPlacement(Guid PointId, string SubsystemId, Guid PageId);

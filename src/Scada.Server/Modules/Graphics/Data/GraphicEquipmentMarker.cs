namespace Scada.Server.Modules.Graphics;

/// <summary>設備在一個圖控版面上的位置（百分比）。</summary>
internal sealed record GraphicEquipmentMarker(string SubsystemId, Guid PageId, Guid EquipmentId, double X, double Y);

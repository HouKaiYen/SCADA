namespace Scada.Server.Modules.Graphics;

/// <summary>另外放上圖控版面的單一設備點位位置（百分比）。</summary>
internal sealed record GraphicPointMarker(string SubsystemId, Guid PageId, Guid PointId, double X, double Y);

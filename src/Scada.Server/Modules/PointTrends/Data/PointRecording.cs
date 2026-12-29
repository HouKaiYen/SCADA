namespace Scada.Server.Modules.PointTrends;

/// <summary>
/// 點位持續記錄的一段時間。有變動才記錄的點位，停機與數值不變在讀值裡沒有差別，以此區分。
/// </summary>
internal sealed record PointRecording(Guid PointId, DateTime StartedAt, DateTime RecordedUntil);

namespace Scada.Server.Modules.PointTrends;

/// <summary>一個點位在一小時內有效讀值的統計；整小時都沒有有效讀值時不保存。</summary>
internal sealed record PointHour(Guid PointId, DateTime HourAt, double Minimum, double Average, double Maximum,
    double GoodSeconds);

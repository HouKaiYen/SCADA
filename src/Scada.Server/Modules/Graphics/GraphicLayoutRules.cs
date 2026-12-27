using static Scada.Server.Modules.Graphics.SubsystemGraphicsService;

namespace Scada.Server.Modules.Graphics;

/// <summary>圖控版面內容的格式檢查，不查資料庫。</summary>
internal static class GraphicLayoutRules
{
    /// <summary>燈具座標的基準圖面大小，與前端保存燈具時的圖面一致。</summary>
    private const double PlanWidth = 1515;
    private const double PlanHeight = 1080;
    private const int MaximumItems = 500;

    /// <summary>單點標記在版面中的編號前綴，其後為設備點位識別碼；沒有前綴的是設備識別碼。</summary>
    public const string PointPrefix = "point:";

    internal sealed record Markers(GraphicEquipmentMarker[] Equipment, GraphicPointMarker[] Points);

    /// <summary>依編號分成設備與單點標記；編號格式不符或重複時回傳 null。</summary>
    public static Markers? ReadMarkers(string subsystemId, Guid pageId, Position[] positions)
    {
        List<GraphicEquipmentMarker> equipment = [];
        List<GraphicPointMarker> points = [];
        foreach (Position item in positions)
        {
            bool single = item.EquipmentId.StartsWith(PointPrefix, StringComparison.Ordinal);
            if (!Guid.TryParse(single ? item.EquipmentId[PointPrefix.Length..] : item.EquipmentId, out Guid id))
            {
                return null;
            }
            if (single)
            {
                points.Add(new(subsystemId, pageId, id, item.X, item.Y));
            }
            else
            {
                equipment.Add(new(subsystemId, pageId, id, item.X, item.Y));
            }
        }
        return equipment.DistinctBy(item => item.EquipmentId).Count() == equipment.Count
            && points.DistinctBy(item => item.PointId).Count() == points.Count
            ? new([.. equipment], [.. points]) : null;
    }

    public static bool Valid(LayoutInput input) =>
        input.Positions is { Length: <= MaximumItems } && input.Lights is { Length: <= MaximumItems }
        && input.Positions.All(item => item is { EquipmentId.Length: > 0 and <= 64 } && Percent(item.X) && Percent(item.Y))
        && input.Lights.All(ValidLight) && input.Lights.Select(item => item.Id).Distinct().Count() == input.Lights.Length;

    private static bool ValidLight(Light? light) => light is { Id.Length: > 0 and <= 64, Name.Length: <= 160, SwitchId.Length: <= 64 }
        && light.Kind switch
        {
            "point" => light is { X: { } x, Y: { } y } && InPlan(x, y),
            "area" => light.Points is { } ring && ValidRing(ring) && (light.Holes ?? []).All(ValidRing),
            _ => false
        };

    private static bool ValidRing(Vertex[]? ring) => ring is { Length: >= 3 and <= MaximumItems } && ring.All(item => InPlan(item.X, item.Y));

    private static bool Percent(double value) => double.IsFinite(value) && value is >= 0 and <= 100;

    private static bool InPlan(double x, double y) =>
        double.IsFinite(x) && double.IsFinite(y) && x is >= 0 and <= PlanWidth && y is >= 0 and <= PlanHeight;
}

using Scada.Server.Modules.Graphics;
using static Scada.Server.Modules.Graphics.SubsystemGraphicsService;

namespace Scada.Server.Tests.Graphics;

/// <summary>圖控版面的格式檢查：標記位置、燈具範圍與編號。</summary>
public sealed class GraphicLayoutRulesTests
{
    private static Light Point(string id, double x, double y) => new(id, "燈", "", "point", x, y, null, null);

    [Fact]
    public void LayoutWithinThePlanIsValid() =>
        Assert.True(GraphicLayoutRules.Valid(new(0, [new("a", 0, 100)],
            [Point("1", 1515, 1080), new("2", "區", "", "area", null, null, [new(0, 0), new(1, 0), new(1, 1)], null)])));

    [Fact]
    public void OutOfRangeDuplicateOrUnknownLightsAreInvalid()
    {
        Assert.False(GraphicLayoutRules.Valid(new(0, [new("a", 101, 0)], [])));
        Assert.False(GraphicLayoutRules.Valid(new(0, [], [Point("1", 1516, 0)])));
        Assert.False(GraphicLayoutRules.Valid(new(0, [], [Point("1", 0, 0), Point("1", 1, 1)])));
        Assert.False(GraphicLayoutRules.Valid(new(0, [], [new("2", "區", "", "area", null, null, [new(0, 0), new(1, 0)], null)])));
        Assert.False(GraphicLayoutRules.Valid(new(0, [], [new("3", "燈", "", "line", 0, 0, null, null)])));
    }

    [Fact]
    public void MarkersAreSplitByPrefixAndRejectDuplicates()
    {
        Guid equipment = Guid.NewGuid();
        Guid point = Guid.NewGuid();
        GraphicLayoutRules.Markers? markers = GraphicLayoutRules.ReadMarkers("hvac", Guid.NewGuid(),
            [new(equipment.ToString(), 1, 2), new("point:" + point, 3, 4)]);

        Assert.Equal(equipment, Assert.Single(markers!.Equipment).EquipmentId);
        Assert.Equal(point, Assert.Single(markers.Points).PointId);
        Assert.Null(GraphicLayoutRules.ReadMarkers("hvac", Guid.NewGuid(), [new("x", 1, 2)]));
        Assert.Null(GraphicLayoutRules.ReadMarkers("hvac", Guid.NewGuid(),
            [new(equipment.ToString(), 1, 2), new(equipment.ToString(), 3, 4)]));
    }
}

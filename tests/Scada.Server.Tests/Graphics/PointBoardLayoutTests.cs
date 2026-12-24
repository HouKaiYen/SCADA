using Scada.Server.Modules.Graphics;

namespace Scada.Server.Tests.Graphics;

// 點位總表的分區與格子規則（add-point-board-pages 2.3）。
public sealed class PointBoardLayoutTests
{
    private static readonly string Pump = "7d5c0c36-52b0-4a53-9d0c-2f7a1a2b3c4d";

    private static BoardItem Tile(string id, BoardRect? at = null, string kind = "group", string? display = null) =>
        new(kind, id, display, at);

    private static BoardSection Section(string id = "a", int? columns = null, string? display = null,
        BoardRect? layout = null, params BoardItem[] items) => new(id, "消防水", columns, display, layout, items);

    private static string? Code(params BoardSection[] sections) => PointBoardLayout.Check(sections)?.Code;

    [Fact]
    public void AcceptsPlacedAndAutomaticTiles()
    {
        Assert.Null(Code(
            Section("a", 4, "card", new(1, 1, 12, 5),
                Tile("g1", new(1, 1, 2, 2), display: "icon"), Tile("g2", new(3, 1, 2, 2)), Tile("g3")),
            Section("b", layout: new(13, 1, 12, 5), items: Tile(Pump, kind: "equipment"))));
        Assert.Null(Code());
    }

    [Theory]
    [InlineData(3)]
    [InlineData(25)]
    public void RejectsColumnsOutsideRange(int columns) =>
        Assert.Equal("columns", Code(Section(columns: columns)));

    [Fact]
    public void RejectsUnknownDisplayAndKind()
    {
        Assert.Equal("display", Code(Section(display: "tile")));
        Assert.Equal("display", Code(Section(items: Tile("g1", display: "tile"))));
        Assert.Equal("kind", Code(Section(items: Tile("g1", kind: "camera"))));
    }

    [Fact]
    public void RejectsTheSameItemTwiceOnOnePage()
    {
        Assert.Equal("duplicateItem", Code(Section("a", items: Tile("g1")), Section("b", items: Tile("g1"))));
        Assert.Equal("duplicateItem", Code(Section(items:
            [Tile(Pump, kind: "point"), Tile(Pump.ToUpperInvariant(), kind: "point")])));
        Assert.Null(Code(Section(items: [Tile(Pump, kind: "point"), Tile(Pump, kind: "equipment")])));
    }

    [Fact]
    public void RejectsTilesBeyondColumnsOrOverlapping()
    {
        // 未指定欄數時為 12 欄
        Assert.Null(Code(Section(items: Tile("g1", new(11, 1, 2, 1)))));
        Assert.Equal("tileRange", Code(Section(items: Tile("g1", new(12, 1, 2, 1)))));
        Assert.Equal("tileRange", Code(Section(items: Tile("g1", new(0, 1, 1, 1)))));
        Assert.Equal("tileRange", Code(Section(items: Tile("g1", new(1, 1, 1, 0)))));
        Assert.Equal("tileRange", Code(Section(items: Tile("g1", new(int.MaxValue, 1, 2, 1)))));
        Assert.Equal("tileOverlap", Code(Section(items: [Tile("g1", new(1, 1, 2, 1)), Tile("g2", new(2, 1, 2, 1))])));
    }

    [Fact]
    public void RejectsSectionsBeyondThePageOrOverlapping()
    {
        Assert.Equal("sectionRange", Code(Section(layout: new(14, 1, 12, 2))));
        Assert.Equal("sectionRange", Code(Section(layout: new(1, 0, 12, 2))));
        Assert.Equal("sectionOverlap", Code(
            Section("a", layout: new(1, 1, 12, 4)), Section("b", layout: new(12, 4, 2, 2))));
    }

    [Fact]
    public void RejectsMissingOrTooLongValues()
    {
        Assert.Equal("section", Code(Section("")));
        Assert.Equal("section", Code(Section(new string('a', 65))));
        Assert.Equal("section", Code(Section("a"), Section("a")));
        Assert.Equal("section", Code(Section() with { Title = new string('名', 65) }));
        Assert.Equal("section", Code(Section() with { Items = null }));
        Assert.Equal("item", Code(Section(items: Tile(new string('g', 65)))));
        Assert.Equal("item", Code(Section(items: Tile("not-a-guid", kind: "point"))));
        Assert.Equal("size", PointBoardLayout.Check(null)?.Code);
        Assert.Equal("size", Code([.. Enumerable.Range(0, 101).Select(index => Section("s" + index))]));
        Assert.Equal("size", Code(Section(items: [.. Enumerable.Range(0, 501).Select(index => Tile("g" + index))])));
    }
}

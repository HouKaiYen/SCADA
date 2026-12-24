using System.Text.Json.Serialization;

namespace Scada.Server.Modules.Graphics;

/// <summary>點位總表整份內容；儲存時整份取代。</summary>
internal sealed record PointBoardInput(int Version, BoardSection?[]? Sections);

/// <summary>分區：Columns 為格線欄數，Display 為格子預設顯示方式，Layout 為整頁格線上的位置。</summary>
internal sealed record BoardSection(
    string? Id,
    string? Title,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] int? Columns,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Display,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] BoardRect? Layout,
    BoardItem?[]? Items);

/// <summary>格子：一個點位、一整台設備或一個警報群組；At 為分區格線上的位置。</summary>
internal sealed record BoardItem(
    string? Kind,
    string? Id,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Display = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] BoardRect? At = null);

/// <summary>從 1 起算的欄、列，以及佔幾欄幾列。</summary>
internal sealed record BoardRect(int X, int Y, int W, int H);

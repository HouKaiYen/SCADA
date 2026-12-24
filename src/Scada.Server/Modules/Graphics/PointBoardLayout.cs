using System.Text.Json;

namespace Scada.Server.Modules.Graphics;

internal sealed record BoardProblem(string Code, string Message);

/// <summary>點位總表的分區與格子規則；欄數與顯示方式須與前端 point-board 一致。</summary>
internal static class PointBoardLayout
{
    public const string Point = "point";
    public const string Equipment = "equipment";
    public const string Group = "group";
    private const int DefaultColumns = 12;
    private const int MinColumns = 4;
    private const int MaxColumns = 24;
    private const int PageColumns = 24;
    private const int MaxRows = 10_000;
    private const int MaxSections = 100;
    private const int MaxItems = 500;
    private const int MaxIdLength = 64;
    private const int MaxTitleLength = 64;
    private static readonly string[] Displays = ["icon", "name", "status", "card"];
    private static readonly string[] Kinds = [Point, Equipment, Group];

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    private sealed record Body(BoardSection[]? Sections);

    /// <summary>讀出圖控版面中的分區；尚未儲存或平面圖頁沒有分區。</summary>
    public static BoardSection[] Read(string? layout) =>
        layout is null ? [] : JsonSerializer.Deserialize<Body>(layout, Json)!.Sections ?? [];

    public static string Write(BoardSection[] sections) => JsonSerializer.Serialize(new Body(sections), Json);

    /// <summary>回傳第一個不符規則之處；全部符合時為 null。</summary>
    public static BoardProblem? Check(BoardSection?[]? sections)
    {
        if (sections is not { Length: <= MaxSections }
            || sections.Sum(section => section?.Items?.Length ?? 0) > MaxItems)
        {
            return new("size", $"分區最多 {MaxSections} 個，格子最多 {MaxItems} 格");
        }

        HashSet<string> sectionIds = [];
        HashSet<(string, string)> used = [];
        List<BoardRect> placedSections = [];
        foreach (BoardSection? section in sections)
        {
            if (section is not { Id.Length: > 0 and <= MaxIdLength, Title.Length: <= MaxTitleLength, Items: not null }
                || !sectionIds.Add(section.Id))
            {
                return new("section", "分區資料不完整或識別碼重複");
            }
            BoardProblem? problem = CheckSection(section, used);
            if (problem is not null)
            {
                return problem;
            }
            if (section.Layout is not BoardRect layout)
            {
                continue;
            }
            if (!Within(layout, PageColumns))
            {
                return new("sectionRange", $"分區位置不可超出 {PageColumns} 欄");
            }
            if (placedSections.Any(other => Overlaps(other, layout)))
            {
                return new("sectionOverlap", "分區位置不可重疊");
            }
            placedSections.Add(layout);
        }
        return null;
    }

    private static BoardProblem? CheckSection(BoardSection section, HashSet<(string, string)> used)
    {
        if (section.Columns is < MinColumns or > MaxColumns)
        {
            return new("columns", $"欄數須為 {MinColumns} 到 {MaxColumns}");
        }
        if (!KnownDisplay(section.Display))
        {
            return new("display", "沒有這種顯示方式");
        }

        List<BoardRect> placed = [];
        foreach (BoardItem? item in section.Items!)
        {
            if (item is not { Id.Length: > 0 and <= MaxIdLength })
            {
                return new("item", "格子資料不完整");
            }
            if (!Kinds.Contains(item.Kind))
            {
                return new("kind", "格子只能是點位、設備或警報群組");
            }
            // 警報群組只存在瀏覽器，不是 GUID 也不查是否存在
            string id = item.Id;
            if (item.Kind != Group)
            {
                if (!Guid.TryParse(id, out Guid parsed))
                {
                    return new("item", "點位與設備的識別碼格式不正確");
                }
                id = parsed.ToString();
            }
            if (!used.Add((item.Kind!, id)))
            {
                return new("duplicateItem", "同一頁的同一個項目最多一格");
            }
            if (!KnownDisplay(item.Display))
            {
                return new("display", "沒有這種顯示方式");
            }
            if (item.At is not BoardRect at)
            {
                continue;
            }
            if (!Within(at, section.Columns ?? DefaultColumns))
            {
                return new("tileRange", "格子位置超出分區欄數");
            }
            if (placed.Any(other => Overlaps(other, at)))
            {
                return new("tileOverlap", "格子位置不可重疊");
            }
            placed.Add(at);
        }
        return null;
    }

    private static bool KnownDisplay(string? display) => display is null || Displays.Contains(display);

    private static bool Within(BoardRect rect, int columns) =>
        rect.X >= 1 && rect.W >= 1 && rect.W <= columns && rect.X <= columns - rect.W + 1
        && rect.Y >= 1 && rect.H >= 1 && rect.H <= MaxRows && rect.Y <= MaxRows;

    private static bool Overlaps(BoardRect a, BoardRect b) =>
        a.X < b.X + b.W && b.X < a.X + a.W && a.Y < b.Y + b.H && b.Y < a.Y + a.H;
}

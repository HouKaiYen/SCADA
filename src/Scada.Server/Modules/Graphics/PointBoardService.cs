using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using Scada.Server.Database;
using Scada.Server.Modules.Equipment;
using Scada.Server.Modules.Site;

namespace Scada.Server.Modules.Graphics;

/// <summary>點位總表頁面的分區與格子，存在該子系統頁面的圖控版面中。</summary>
internal sealed class PointBoardService(ScadaDbContext database)
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    private sealed record Body(BoardSection[] Sections);
    private sealed record Error(string Code);

    /// <summary>已刪除的設備與點位不回傳；<paramref name="only"/> 有值時（訪客）只回這些子系統的項目，也不回警報群組。</summary>
    public async Task<OperationResult> GetAsync(string subsystemId, Guid pageId, string[]? only, CancellationToken token)
    {
        if (!await BoardPageExistsAsync(subsystemId, pageId, token))
        {
            return OperationResult.Missing;
        }

        GraphicPage? page = await database.Set<GraphicPage>().AsNoTracking()
            .SingleOrDefaultAsync(item => item.SubsystemId == subsystemId && item.PageId == pageId, token);
        BoardSection[] sections = page is null ? [] : JsonSerializer.Deserialize<Body>(page.Layout, Json)!.Sections;
        HashSet<(string?, string?)> readable = await ExistingAsync(sections, only, token);
        return OperationResult.Completed(new
        {
            version = page?.Version ?? 0,
            sections = sections.Select(section => section with
            {
                Items = [.. section.Items!.Where(item =>
                    item!.Kind == PointBoardLayout.Group ? only is null : readable.Contains((item.Kind, item.Id)))]
            })
        });
    }

    /// <summary>整份取代總表內容；引用的設備或點位有任何一個不存在時整份拒絕。</summary>
    public async Task<OperationResult> SaveAsync(string subsystemId, Guid pageId, PointBoardInput input, CancellationToken token)
    {
        if (!await BoardPageExistsAsync(subsystemId, pageId, token))
        {
            return OperationResult.Missing;
        }
        if (PointBoardLayout.Check(input.Sections) is { } problem)
        {
            return Rejected(problem);
        }

        GraphicPage? page = await database.Set<GraphicPage>()
            .SingleOrDefaultAsync(item => item.SubsystemId == subsystemId && item.PageId == pageId, token);
        if ((page?.Version ?? 0) != input.Version)
        {
            return OperationResult.Conflict;
        }

        BoardSection[] sections = [.. input.Sections!.Select(section => Normalize(section!))];
        HashSet<(string?, string?)> existing = await ExistingAsync(sections, null, token);
        if (sections.SelectMany(section => section.Items!).Any(item =>
            item!.Kind != PointBoardLayout.Group && !existing.Contains((item.Kind, item.Id))))
        {
            return Rejected(new("missingReference", "有設備或點位已不存在，請重新讀取點位總表"));
        }

        string layout = JsonSerializer.Serialize(new Body(sections), Json);
        if (page is null)
        {
            page = new GraphicPage { SubsystemId = subsystemId, PageId = pageId, Layout = layout, Version = 1 };
            database.Add(page);
        }
        else
        {
            page.Layout = layout;
            page.Version++;
        }

        try
        {
            await database.SaveChangesAsync(token);
        }
        catch (DbUpdateException error) when (error is DbUpdateConcurrencyException || error.InnerException is PostgresException
        { SqlState: PostgresErrorCodes.UniqueViolation or PostgresErrorCodes.ForeignKeyViolation })
        {
            return OperationResult.Conflict;
        }
        return OperationResult.Completed(new { version = page.Version, sections });
    }

    /// <summary>點位與設備的識別碼統一為小寫格式，與其他 API 回傳的一致。</summary>
    private static BoardSection Normalize(BoardSection section) => section with
    {
        Items = [.. section.Items!.Select(item => item!.Kind == PointBoardLayout.Group
            ? item : item with { Id = Guid.Parse(item.Id!).ToString() })]
    };

    /// <summary>版面引用的設備與點位中仍存在（且屬於 <paramref name="only"/> 子系統）者，以 (kind, id) 表示。</summary>
    private async Task<HashSet<(string?, string?)>> ExistingAsync(BoardSection[] sections, string[]? only,
        CancellationToken token)
    {
        ILookup<string, Guid> wanted = sections.SelectMany(section => section.Items!)
            .Where(item => item!.Kind != PointBoardLayout.Group)
            .ToLookup(item => item!.Kind!, item => Guid.Parse(item!.Id!));
        Guid[] equipmentIds = [.. wanted[PointBoardLayout.Equipment]];
        Guid[] pointIds = [.. wanted[PointBoardLayout.Point]];
        IQueryable<EquipmentItem> visible = database.Set<EquipmentItem>()
            .Where(item => only == null || only.Contains(item.SubsystemId));

        List<Guid> equipment = await visible.Where(item => equipmentIds.Contains(item.Id))
            .Select(item => item.Id).ToListAsync(token);
        List<Guid> points = await database.Set<EquipmentPoint>()
            .Where(point => pointIds.Contains(point.PointId) && visible.Any(item => item.Id == point.EquipmentId))
            .Select(point => point.PointId).ToListAsync(token);
        return
        [
            .. equipment.Select(id => (PointBoardLayout.Equipment, id.ToString())),
            .. points.Select(id => (PointBoardLayout.Point, id.ToString()))
        ];
    }

    private Task<bool> BoardPageExistsAsync(string subsystemId, Guid pageId, CancellationToken token) =>
        database.Set<SiteSubsystemPage>().AnyAsync(link => link.SubsystemId == subsystemId && link.PageId == pageId
            && database.Set<SitePage>().Any(page => page.Id == pageId && page.Kind == SitePage.Board), token);

    private static OperationResult Rejected(BoardProblem problem)
    {
        ValidationFailure failure = new() { Details = new[] { new Error(problem.Code) } };
        failure.Add("sections", problem.Message);
        return OperationResult.Rejected(failure);
    }
}

using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Npgsql;
using Scada.Server.Database;
using Scada.Server.Modules.Equipment;
using Scada.Server.Modules.Site;
using static Scada.Server.Modules.Graphics.GraphicLayoutRules;

namespace Scada.Server.Modules.Graphics;

/// <summary>子系統頁面的圖控版面（設備與單點位置、燈具）與子系統的標記設定；平面圖取自案場配置，不在這裡保存。</summary>
internal sealed class SubsystemGraphicsService(ScadaDbContext database)
{
    private const int DefaultMarkerSize = 60;
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    internal sealed record Position(string EquipmentId, double X, double Y);
    internal sealed record Vertex(double X, double Y);
    internal sealed record Light(string Id, string Name, string SwitchId, string Kind, double? X, double? Y,
        Vertex[]? Points, Vertex[][]? Holes);
    private sealed record LayoutBody(Light[] Lights);
    internal sealed record LayoutInput(int Version, Position[] Positions, Light[] Lights);
    internal sealed record SettingsInput(int Revision, int MarkerSize, bool ShowLabels);

    /// <summary><paramref name="only"/> 有值時（訪客）只回這些子系統的設備與點位標記。</summary>
    public async Task<OperationResult> GetLayoutAsync(string subsystemId, Guid pageId, string[]? only, CancellationToken token)
    {
        if (!await PlanPageExistsAsync(subsystemId, pageId, token))
        {
            return OperationResult.Missing;
        }

        GraphicPage? page = await database.Set<GraphicPage>().AsNoTracking()
            .SingleOrDefaultAsync(item => item.SubsystemId == subsystemId && item.PageId == pageId, token);
        Position[] equipment = [.. (await database.Set<GraphicEquipmentMarker>().AsNoTracking()
            .Where(item => item.SubsystemId == subsystemId && item.PageId == pageId)
            .OrderBy(item => item.EquipmentId).ToListAsync(token))
            .Select(item => new Position(item.EquipmentId.ToString(), item.X, item.Y))];
        Position[] points = [.. (await database.Set<GraphicPointMarker>().AsNoTracking()
            .Where(item => item.SubsystemId == subsystemId && item.PageId == pageId)
            .OrderBy(item => item.PointId).ToListAsync(token))
            .Select(item => new Position(PointPrefix + item.PointId, item.X, item.Y))];
        Light[] lights = page is null ? [] : JsonSerializer.Deserialize<LayoutBody>(page.Layout, Json)!.Lights;
        if (only is not null)
        {
            HashSet<string> open = await MarkersInAsync(only, token);
            equipment = [.. equipment.Where(item => open.Contains(item.EquipmentId))];
            points = [.. points.Where(item => open.Contains(item.EquipmentId))];
        }
        return OperationResult.Completed(new { version = page?.Version ?? 0, positions = equipment.Concat(points), lights });
    }

    /// <summary>整份取代版面與標記位置；引用的設備或點位有任何一個不存在時整份拒絕。</summary>
    public async Task<OperationResult> SaveLayoutAsync(string subsystemId, Guid pageId, LayoutInput input, CancellationToken token)
    {
        if (!await PlanPageExistsAsync(subsystemId, pageId, token))
        {
            return OperationResult.Missing;
        }
        if (!Valid(input) || ReadMarkers(subsystemId, pageId, input.Positions) is not { } markers)
        {
            return OperationResult.Invalid;
        }

        GraphicPage? page = await database.Set<GraphicPage>()
            .SingleOrDefaultAsync(item => item.SubsystemId == subsystemId && item.PageId == pageId, token);
        if ((page?.Version ?? 0) != input.Version)
        {
            return OperationResult.Conflict;
        }
        if (!await AllExistAsync(markers, token))
        {
            return MissingReference();
        }

        string layout = JsonSerializer.Serialize(new LayoutBody(input.Lights), Json);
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

        await using IDbContextTransaction transaction = await database.Database.BeginTransactionAsync(token);
        try
        {
            // 先寫版面：版本比對在此鎖住該列，之後的標記取代不會與另一次儲存交錯
            await database.SaveChangesAsync(token);
            await database.Set<GraphicEquipmentMarker>()
                .Where(item => item.SubsystemId == subsystemId && item.PageId == pageId).ExecuteDeleteAsync(token);
            await database.Set<GraphicPointMarker>()
                .Where(item => item.SubsystemId == subsystemId && item.PageId == pageId).ExecuteDeleteAsync(token);
            database.AddRange(markers.Equipment);
            database.AddRange(markers.Points);
            await database.SaveChangesAsync(token);
            await transaction.CommitAsync(token);
        }
        catch (DbUpdateException error) when (error.InnerException is PostgresException
        { SqlState: PostgresErrorCodes.ForeignKeyViolation })
        {
            return MissingReference();
        }
        catch (DbUpdateException error) when (IsConcurrentSave(error))
        {
            return OperationResult.Conflict;
        }
        return OperationResult.Completed(new { version = page.Version, input.Positions, input.Lights });
    }

    public async Task<OperationResult> GetSettingsAsync(string subsystemId, CancellationToken token)
    {
        if (!await database.Set<SiteSubsystem>().AnyAsync(item => item.Id == subsystemId, token))
        {
            return OperationResult.Missing;
        }

        GraphicSettings? settings = await database.Set<GraphicSettings>().AsNoTracking()
            .SingleOrDefaultAsync(item => item.SubsystemId == subsystemId, token);
        return OperationResult.Completed(new
        {
            revision = settings?.Revision ?? 0,
            markerSize = settings?.MarkerSize ?? DefaultMarkerSize,
            showLabels = settings?.ShowLabels ?? false
        });
    }

    public async Task<OperationResult> SaveSettingsAsync(string subsystemId, SettingsInput input, CancellationToken token)
    {
        if (!await database.Set<SiteSubsystem>().AnyAsync(item => item.Id == subsystemId, token))
        {
            return OperationResult.Missing;
        }
        if (input.MarkerSize is < 20 or > 200)
        {
            return OperationResult.Invalid;
        }

        GraphicSettings? settings = await database.Set<GraphicSettings>().SingleOrDefaultAsync(item => item.SubsystemId == subsystemId, token);
        if ((settings?.Revision ?? 0) != input.Revision)
        {
            return OperationResult.Conflict;
        }
        if (settings is null)
        {
            settings = new GraphicSettings { SubsystemId = subsystemId, MarkerSize = input.MarkerSize, ShowLabels = input.ShowLabels, Revision = 1 };
            database.Add(settings);
        }
        else
        {
            settings.MarkerSize = input.MarkerSize;
            settings.ShowLabels = input.ShowLabels;
            settings.Revision++;
        }

        return await SaveAsync(new { revision = settings.Revision, input.MarkerSize, input.ShowLabels }, token);
    }

    /// <summary>這些子系統的設備與點位，以版面中的標記編號表示。</summary>
    private async Task<HashSet<string>> MarkersInAsync(string[] subsystems, CancellationToken token)
    {
        IQueryable<EquipmentItem> items = database.Set<EquipmentItem>().Where(item => subsystems.Contains(item.SubsystemId));
        HashSet<string> markers = [.. (await items.Select(item => item.Id).ToListAsync(token)).Select(id => id.ToString())];
        markers.UnionWith((await database.Set<EquipmentPoint>().Where(point => items.Any(item => item.Id == point.EquipmentId))
            .Select(point => point.PointId).ToListAsync(token)).Select(id => PointPrefix + id));
        return markers;
    }

    /// <summary>子系統有使用這個平面圖頁；點位總表另由 <see cref="PointBoardService"/> 讀寫。</summary>
    private Task<bool> PlanPageExistsAsync(string subsystemId, Guid pageId, CancellationToken token) =>
        database.Set<SiteSubsystemPage>().AnyAsync(link => link.SubsystemId == subsystemId && link.PageId == pageId
            && database.Set<SitePage>().Any(page => page.Id == pageId && page.Kind == SitePage.Plan), token);

    private async Task<OperationResult> SaveAsync(object result, CancellationToken token)
    {
        try
        {
            await database.SaveChangesAsync(token);
        }
        catch (DbUpdateException error) when (IsConcurrentSave(error))
        {
            return OperationResult.Conflict;
        }
        return OperationResult.Completed(result);
    }

    private static bool IsConcurrentSave(DbUpdateException error) => error is DbUpdateConcurrencyException
        || error.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation };

    private static OperationResult MissingReference() =>
        OperationResult.ConflictBecause("missingReference", "有設備或點位已不存在，請重新讀取圖控版面。");

    private async Task<bool> AllExistAsync(Markers markers, CancellationToken token)
    {
        Guid[] equipment = [.. markers.Equipment.Select(item => item.EquipmentId)];
        Guid[] points = [.. markers.Points.Select(item => item.PointId)];
        return await database.Set<EquipmentItem>().CountAsync(item => equipment.Contains(item.Id), token) == equipment.Length
            && await database.Set<EquipmentPoint>().CountAsync(item => points.Contains(item.PointId), token) == points.Length;
    }


}

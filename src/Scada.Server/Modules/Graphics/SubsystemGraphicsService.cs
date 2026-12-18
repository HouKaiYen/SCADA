using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using Scada.Server.Database;
using Scada.Server.Modules.Accounts.Roles;
using Scada.Server.Modules.Site;

namespace Scada.Server.Modules.Graphics;

/// <summary>子系統頁面的圖控版面（設備位置與燈具）與子系統的標記設定；平面圖取自案場配置，不在這裡保存。</summary>
internal sealed class SubsystemGraphicsService(ScadaDbContext database)
{
    /// <summary>燈具座標的基準圖面大小，與前端保存燈具時的圖面一致。</summary>
    private const double PlanWidth = 1515;
    private const double PlanHeight = 1080;
    private const int DefaultMarkerSize = 60;
    private const int MaximumItems = 500;
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    internal sealed record Position(string EquipmentId, double X, double Y);
    internal sealed record Vertex(double X, double Y);
    internal sealed record Light(string Id, string Name, string SwitchId, string Kind, double? X, double? Y,
        Vertex[]? Points, Vertex[][]? Holes);
    internal sealed record LayoutBody(Position[] Positions, Light[] Lights);
    internal sealed record LayoutInput(int Version, Position[] Positions, Light[] Lights);
    internal sealed record SettingsInput(int Revision, int MarkerSize, bool ShowLabels);

    public async Task<OperationResult> GetLayoutAsync(string subsystemId, Guid pageId, CancellationToken token)
    {
        if (!await PageExistsAsync(subsystemId, pageId, token))
        {
            return OperationResult.Missing;
        }

        GraphicPage? page = await database.Set<GraphicPage>().AsNoTracking()
            .SingleOrDefaultAsync(item => item.Slug == RoleAccess.Slug(subsystemId, pageId), token);
        LayoutBody layout = page is null || page.Layout.StartsWith('[')
            ? new LayoutBody([], []) : JsonSerializer.Deserialize<LayoutBody>(page.Layout, Json)!;
        return OperationResult.Completed(new { version = page?.Version ?? 0, layout.Positions, layout.Lights });
    }

    public async Task<OperationResult> SaveLayoutAsync(string subsystemId, Guid pageId, LayoutInput input, CancellationToken token)
    {
        if (!await PageExistsAsync(subsystemId, pageId, token))
        {
            return OperationResult.Missing;
        }
        if (!Valid(input))
        {
            return OperationResult.Invalid;
        }

        string slug = RoleAccess.Slug(subsystemId, pageId);
        GraphicPage? page = await database.Set<GraphicPage>().SingleOrDefaultAsync(item => item.Slug == slug, token);
        if ((page?.Version ?? 0) != input.Version)
        {
            return OperationResult.Conflict;
        }

        string layout = JsonSerializer.Serialize(new LayoutBody(input.Positions, input.Lights), Json);
        if (page is null)
        {
            string title = await database.Set<SitePage>().Where(item => item.Id == pageId).Select(item => item.Name).SingleAsync(token);
            page = new GraphicPage { Slug = slug, Title = title, Layout = layout, Version = 1 };
            database.Add(page);
        }
        else
        {
            page.Layout = layout;
            page.Version++;
        }

        return await SaveAsync(new { version = page.Version, input.Positions, input.Lights }, token);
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

    private Task<bool> PageExistsAsync(string subsystemId, Guid pageId, CancellationToken token) =>
        database.Set<SiteSubsystemPage>().AnyAsync(link => link.SubsystemId == subsystemId && link.PageId == pageId, token);

    private async Task<OperationResult> SaveAsync(object result, CancellationToken token)
    {
        try
        {
            await database.SaveChangesAsync(token);
        }
        catch (DbUpdateException error) when (error is DbUpdateConcurrencyException
            || error.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation })
        {
            return OperationResult.Conflict;
        }
        return OperationResult.Completed(result);
    }

    private static bool Valid(LayoutInput input) =>
        input.Positions is { Length: <= MaximumItems } && input.Lights is { Length: <= MaximumItems }
        && input.Positions.All(item => item is { EquipmentId.Length: > 0 and <= 64 } && Percent(item.X) && Percent(item.Y))
        && input.Positions.Select(item => item.EquipmentId).Distinct().Count() == input.Positions.Length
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

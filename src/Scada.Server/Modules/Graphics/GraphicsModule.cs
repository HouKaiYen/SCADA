using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using Scada.Server.Database;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Acquisition;

namespace Scada.Server.Modules.Graphics;

internal static partial class GraphicsModule
{
    private const int ImageLimit = 5 * 1024 * 1024;
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    private sealed record Marker(Guid PointId, double X, double Y);
    private sealed record ImageInput(string MediaType, string Base64);
    private sealed record PageInput(string Title, int? Version, ImageInput? Image, Marker[] Placements);
    private sealed record PageInfo(string Slug, string Title, int Version, string BackgroundPath, Marker[] Placements);
    private sealed record PageRow(string Slug, string Title, int Version, string Layout);
    private sealed record BackgroundRow(byte[] Background, string MediaType);
    private sealed record SampleRow(Guid PointId, string Name, bool Enabled, PointSample? Sample);

    public static void MapGraphics(this WebApplication app)
    {
        RouteGroupBuilder routes = app.MapGroup("/api/graphics").RequireAuthorization();
        routes.MapGet("/", ListAsync);
        routes.MapGet("/{slug}", GetAsync);
        routes.MapGet("/{slug}/background", BackgroundAsync);
        routes.MapGet("/{slug}/samples", SamplesAsync);
        routes.MapPut("/{slug}", SaveAsync).RequireAuthorization(AccountsModule.Import);
    }

    private static async Task<IResult> ListAsync(ScadaDbContext database, CancellationToken token) =>
        Results.Ok(await database.Set<GraphicPage>().AsNoTracking()
            .OrderBy(page => page.Title).ThenBy(page => page.Slug)
            .Select(page => new { page.Slug, page.Title }).ToListAsync(token));

    private static async Task<PageInfo?> ReadPageAsync(string slug, ScadaDbContext database, CancellationToken token)
    {
        PageRow? page = await database.Set<GraphicPage>().AsNoTracking().Where(page => page.Slug == slug)
            .Select(page => new PageRow(page.Slug, page.Title, page.Version, page.Layout)).SingleOrDefaultAsync(token);
        return page is null ? null : new PageInfo(page.Slug, page.Title, page.Version,
            $"/api/graphics/{page.Slug}/background?v={page.Version}", JsonSerializer.Deserialize<Marker[]>(page.Layout, Json)!);
    }

    private static async Task<IResult> GetAsync(string slug, ScadaDbContext database, CancellationToken token)
    {
        PageInfo? page = await ReadPageAsync(slug, database, token);
        return page is null ? Results.NotFound() : Results.Ok(page);
    }

    private static async Task<IResult> BackgroundAsync(string slug, ScadaDbContext database, HttpContext context, CancellationToken token)
    {
        BackgroundRow? background = await database.Set<GraphicPage>().AsNoTracking().Where(page => page.Slug == slug)
            .Select(page => new BackgroundRow(page.Background, page.MediaType)).SingleOrDefaultAsync(token);
        if (background is null)
        {
            return Results.NotFound();
        }

        context.Response.Headers.CacheControl = "private, no-store";
        context.Response.Headers.XContentTypeOptions = "nosniff";
        return Results.File(background.Background, background.MediaType);
    }

    private static async Task<IResult> SamplesAsync(string slug, ScadaDbContext database, CancellationToken token)
    {
        PageInfo? page = await ReadPageAsync(slug, database, token);
        if (page is null)
        {
            return Results.NotFound();
        }

        Guid[] ids = page.Placements.Select(item => item.PointId).ToArray();
        DbSet<PointSample> samples = database.Set<PointSample>();
        List<SampleRow> readings = await database.Set<EquipmentData.Point>().AsNoTracking().Where(point => ids.Contains(point.Id))
            .Select(point => new SampleRow(point.Id, point.Name, point.Enabled, samples.Where(item => item.PointId == point.Id)
                .OrderByDescending(item => item.SampledAt).FirstOrDefault())).ToListAsync(token);
        return Results.Ok(readings.Select(item => new
        {
            item.PointId,
            item.Name,
            value = item.Enabled ? item.Sample?.Value : null,
            sampledAt = item.Sample?.SampledAt,
            quality = item.Enabled ? item.Sample?.Quality ?? "noData" : "disabled"
        }));
    }

    private static async Task<IResult> SaveAsync(string slug, PageInput input, ScadaDbContext database, CancellationToken token)
    {
        if (!ValidSlug().IsMatch(slug) || string.IsNullOrWhiteSpace(input.Title) || input.Title.Length > 160
            || input.Placements is not { Length: <= 500 }
            || input.Placements.Any(marker => marker is null || !ValidPosition(marker.X) || !ValidPosition(marker.Y)))
        {
            return Results.BadRequest();
        }

        Guid[] ids = input.Placements.Select(marker => marker.PointId).Distinct().ToArray();
        if (ids.Length != input.Placements.Length
            || await database.Set<EquipmentData.Point>().CountAsync(point => ids.Contains(point.Id), token) != ids.Length)
        {
            return Results.BadRequest();
        }

        byte[]? background = null;
        if (input.Image is ImageInput image && !TryDecodeImage(image, out background))
        {
            return Results.BadRequest();
        }

        GraphicPage? page = await database.Set<GraphicPage>().SingleOrDefaultAsync(candidate => candidate.Slug == slug, token);
        if (page?.Version != input.Version)
        {
            return Results.Conflict();
        }

        string layout = JsonSerializer.Serialize(input.Placements, Json);
        if (page is null)
        {
            if (background is null)
            {
                return Results.BadRequest();
            }
            page = new GraphicPage
            {
                Slug = slug,
                Title = input.Title.Trim(),
                Layout = layout,
                Version = 1,
                Background = background,
                MediaType = input.Image!.MediaType
            };
            database.Add(page);
        }
        else
        {
            page.Title = input.Title.Trim();
            page.Layout = layout;
            page.Version++;
            if (background is not null)
            {
                page.Background = background;
                page.MediaType = input.Image!.MediaType;
            }
        }

        try
        {
            await database.SaveChangesAsync(token);
        }
        catch (DbUpdateException error) when (error is DbUpdateConcurrencyException
            || error.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation })
        {
            return Results.Conflict();
        }

        return Results.Ok(new PageInfo(page.Slug, page.Title, page.Version,
            $"/api/graphics/{page.Slug}/background?v={page.Version}", input.Placements));
    }

    private static bool ValidPosition(double value) => double.IsFinite(value) && value is >= 0 and <= 1;

    private static bool TryDecodeImage(ImageInput image, out byte[]? bytes)
    {
        bytes = null;
        if (image.Base64 is not { Length: > 0 and <= ((ImageLimit + 2) / 3 * 4) })
        {
            return false;
        }
        try
        {
            bytes = Convert.FromBase64String(image.Base64);
        }
        catch (FormatException)
        {
            return false;
        }

        ReadOnlySpan<byte> data = bytes;
        return data.Length <= ImageLimit && image.MediaType switch
        {
            "image/png" => data.StartsWith(new byte[] { 137, 80, 78, 71, 13, 10, 26, 10 }),
            "image/jpeg" => data.StartsWith(new byte[] { 255, 216, 255 }),
            "image/webp" => data.Length >= 12 && data.StartsWith("RIFF"u8) && data[8..].StartsWith("WEBP"u8),
            _ => false
        };
    }

    [GeneratedRegex("^[a-z0-9][a-z0-9-]{0,63}$", RegexOptions.CultureInvariant)]
    private static partial Regex ValidSlug();
}

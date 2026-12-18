using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using Scada.Server.Database;
using Scada.Server.Modules.Acquisition;
using Scada.Server.Modules.Points;

namespace Scada.Server.Modules.Graphics;

internal sealed partial class GraphicsService(ScadaDbContext database)
{
    private const int ImageLimit = 5 * 1024 * 1024;
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    internal sealed record Marker(Guid PointId, double X, double Y);
    internal sealed record ImageInput(string MediaType, string Base64);
    internal sealed record PageInput(string Title, int? Version, ImageInput? Image, Marker[] Placements);
    private sealed record PageInfo(string Slug, string Title, int Version, string BackgroundPath, Marker[] Placements);
    private sealed record PageRow(string Slug, string Title, int Version, string Layout);
    internal sealed record BackgroundRow(byte[] Background, string MediaType);
    private sealed record SampleRow(Guid PointId, string Name, bool Enabled, PointSample? Sample);

    public async Task<OperationResult> ListAsync(string[]? visiblePages, CancellationToken token) =>
        OperationResult.Completed(await database.Set<GraphicPage>().AsNoTracking()
            .Where(page => visiblePages == null || visiblePages.Contains(page.Slug))
            .OrderBy(page => page.Title).ThenBy(page => page.Slug)
            .Select(page => new { page.Slug, page.Title }).ToListAsync(token));

    private static async Task<PageInfo?> ReadPageAsync(string slug, ScadaDbContext database, CancellationToken token)
    {
        PageRow? page = await database.Set<GraphicPage>().AsNoTracking().Where(page => page.Slug == slug)
            .Select(page => new PageRow(page.Slug, page.Title, page.Version, page.Layout)).SingleOrDefaultAsync(token);
        return page is null ? null : new PageInfo(page.Slug, page.Title, page.Version,
            $"/api/graphics/{page.Slug}/background?v={page.Version}", LegacyMarkers(page.Layout));
    }

    /// <summary>舊圖控的版面是點位標記陣列；子系統頁面的版面是物件，沒有點位標記。</summary>
    private static Marker[] LegacyMarkers(string layout) =>
        layout.StartsWith('[') ? JsonSerializer.Deserialize<Marker[]>(layout, Json)! : [];

    public async Task<OperationResult> GetAsync(string slug, CancellationToken token)
    {
        PageInfo? page = await ReadPageAsync(slug, database, token);
        return page is null ? OperationResult.Missing : OperationResult.Completed(page);
    }

    internal async Task<Guid[]?> PagePointsAsync(string slug, CancellationToken token)
    {
        PageInfo? page = await ReadPageAsync(slug, database, token);
        return page?.Placements.Select(marker => marker.PointId).ToArray();
    }

    public Task<BackgroundRow?> BackgroundAsync(string slug, CancellationToken token) =>
        database.Set<GraphicPage>().AsNoTracking().Where(page => page.Slug == slug)
            .Where(page => page.Background != null && page.MediaType != null)
            .Select(page => new BackgroundRow(page.Background!, page.MediaType!)).SingleOrDefaultAsync(token);

    public async Task<OperationResult> SamplesAsync(string slug, CancellationToken token)
    {
        PageInfo? page = await ReadPageAsync(slug, database, token);
        if (page is null)
        {
            return OperationResult.Missing;
        }

        Guid[] ids = page.Placements.Select(item => item.PointId).ToArray();
        DbSet<PointSample> samples = database.Set<PointSample>();
        List<SampleRow> readings = await database.Set<Point>().AsNoTracking().Where(point => ids.Contains(point.Id))
            .Select(point => new SampleRow(point.Id, point.Name, point.Enabled, samples.Where(item => item.PointId == point.Id)
                .OrderByDescending(item => item.SampledAt).FirstOrDefault())).ToListAsync(token);
        return OperationResult.Completed(readings.Select(item => new
        {
            item.PointId,
            item.Name,
            value = item.Enabled ? item.Sample?.Value : null,
            sampledAt = item.Sample?.SampledAt,
            version = item.Sample?.Version,
            quality = item.Enabled ? item.Sample?.Quality ?? "noData" : "disabled"
        }));
    }

    public async Task<OperationResult> SaveAsync(string slug, PageInput input, CancellationToken token)
    {
        if (!ValidSlug().IsMatch(slug) || string.IsNullOrWhiteSpace(input.Title) || input.Title.Length > 160
            || input.Placements is not { Length: <= 500 }
            || input.Placements.Any(marker => marker is null || !ValidPosition(marker.X) || !ValidPosition(marker.Y)))
        {
            return OperationResult.Invalid;
        }

        Guid[] ids = input.Placements.Select(marker => marker.PointId).Distinct().ToArray();
        if (ids.Length != input.Placements.Length
            || await database.Set<Point>().CountAsync(point => ids.Contains(point.Id), token) != ids.Length)
        {
            return OperationResult.Invalid;
        }

        byte[]? background = null;
        if (input.Image is ImageInput image && !TryDecodeImage(image, out background))
        {
            return OperationResult.Invalid;
        }

        GraphicPage? page = await database.Set<GraphicPage>().SingleOrDefaultAsync(candidate => candidate.Slug == slug, token);
        if (page is { Background: null } || page?.Version != input.Version)
        {
            return OperationResult.Conflict;
        }

        string layout = JsonSerializer.Serialize(input.Placements, Json);
        if (page is null)
        {
            if (background is null)
            {
                return OperationResult.Invalid;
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
            return OperationResult.Conflict;
        }

        return OperationResult.Completed(new PageInfo(page.Slug, page.Title, page.Version,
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

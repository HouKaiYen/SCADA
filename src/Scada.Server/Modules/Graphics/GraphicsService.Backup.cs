using System.Security.Cryptography;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;

namespace Scada.Server.Modules.Graphics;

internal sealed partial class GraphicsService
{
    private const int BackupFormatVersion = 1;
    internal const int BundleLimitBytes = 24 * 1024 * 1024;
    private const int BundlePageLimit = 128;
    private const long BundleBackgroundLimit = 16 * 1024 * 1024;

    internal sealed record BackupPage(string Slug, string Title, ImageInput Background, Marker[] Placements);
    internal sealed record PageBackup(int Version, BackupPage Page, string Sha256);
    internal sealed record BundlePage(int Revision, PageBackup Backup);
    internal sealed record PageBundle(int Version, BundlePage[] Pages, string Sha256);
    internal sealed record RestoreBundle(PageBundle Bundle, Dictionary<string, int?> ExpectedVersions);

    public async Task<PageBackup?> ExportBackupAsync(string slug, CancellationToken token)
    {
        GraphicPage? source = await database.Set<GraphicPage>().AsNoTracking()
            .SingleOrDefaultAsync(page => page.Slug == slug && page.Background != null, token);
        if (source is null)
        {
            return null;
        }

        return CreateBackup(source);
    }

    public Task<OperationResult> RestoreBackupAsync(string slug, int? expectedVersion, PageBackup backup, CancellationToken token)
    {
        if (!ValidBackup(backup) || backup.Page.Slug != slug)
        {
            return Task.FromResult(OperationResult.Invalid);
        }
        BackupPage page = backup.Page;
        return SaveAsync(slug, new PageInput(page.Title, expectedVersion, page.Background, page.Placements), token);
    }

    public async Task<OperationResult> ExportBundleAsync(CancellationToken token)
    {
        await using IDbContextTransaction transaction = await database.Database.BeginTransactionAsync(
            System.Data.IsolationLevel.RepeatableRead, token);
        // 子系統頁面沒有自帶背景，不屬於舊圖控備份
        IQueryable<GraphicPage> query = database.Set<GraphicPage>().AsNoTracking().Where(page => page.Background != null);
        if (await query.CountAsync(token) > BundlePageLimit
            || await query.SumAsync(page => (long)page.Background!.Length, token) > BundleBackgroundLimit)
        {
            return OperationResult.Invalid;
        }

        List<GraphicPage> pages = await query.OrderBy(page => page.Slug).ToListAsync(token);
        BundlePage[] backups = pages.Select(page => new BundlePage(page.Version, CreateBackup(page))).ToArray();
        PageBundle bundle = new(BackupFormatVersion, backups, Convert.ToHexString(BundleHash(backups)));
        await transaction.CommitAsync(token);
        return OperationResult.Completed(bundle);
    }

    public async Task<OperationResult> RestoreBundleAsync(RestoreBundle input, CancellationToken token)
    {
        if (input.Bundle is not { Version: BackupFormatVersion, Pages.Length: <= BundlePageLimit } bundle
            || input.ExpectedVersions is null || bundle.Pages.Length != input.ExpectedVersions.Count
            || bundle.Pages.Any(entry => entry is not { Revision: > 0 } || !ValidBackup(entry.Backup)
                || !input.ExpectedVersions.ContainsKey(entry.Backup.Page.Slug))
            || bundle.Pages.Select(entry => entry.Backup.Page.Slug).Distinct(StringComparer.Ordinal).Count() != bundle.Pages.Length
            || !Matches(bundle.Sha256, BundleHash(bundle.Pages)))
        {
            return OperationResult.Invalid;
        }

        await using IDbContextTransaction transaction = await database.Database.BeginTransactionAsync(token);
        foreach (BundlePage entry in bundle.Pages.OrderBy(item => item.Backup.Page.Slug, StringComparer.Ordinal))
        {
            BackupPage page = entry.Backup.Page;
            OperationResult result = await SaveAsync(page.Slug, new PageInput(page.Title,
                input.ExpectedVersions[page.Slug], page.Background, page.Placements), token);
            if (result.Status != OperationStatus.Completed)
            {
                return result;
            }
        }
        await transaction.CommitAsync(token);
        return OperationResult.Completed(new { restored = bundle.Pages.Length });
    }

    private static PageBackup CreateBackup(GraphicPage source)
    {
        BackupPage page = new(source.Slug, source.Title, new ImageInput(source.MediaType!, Convert.ToBase64String(source.Background!)),
            JsonSerializer.Deserialize<Marker[]>(source.Layout, Json)!);
        return new PageBackup(BackupFormatVersion, page, Convert.ToHexString(PageHash(page)));
    }

    private static bool ValidBackup(PageBackup? backup) =>
        backup is { Version: BackupFormatVersion, Page: { Slug: not null, Background: { MediaType: not null, Base64: not null } } page }
        && Matches(backup.Sha256, PageHash(page));

    private static bool Matches(string? sha256, byte[] hash) =>
        sha256 is { Length: 64 } && sha256.All(char.IsAsciiHexDigit)
        && CryptographicOperations.FixedTimeEquals(Convert.FromHexString(sha256), hash);

    private static byte[] PageHash(BackupPage page) => SHA256.HashData(JsonSerializer.SerializeToUtf8Bytes(page, Json));

    private static byte[] BundleHash(IEnumerable<BundlePage> pages) => SHA256.HashData(JsonSerializer.SerializeToUtf8Bytes(
        pages.Select(entry => new { entry.Revision, entry.Backup.Page.Slug, entry.Backup.Sha256 }), Json));
}

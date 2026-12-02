using System.Security.Cryptography;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;

namespace Scada.Server.Modules.Graphics;

internal sealed partial class GraphicsApiService
{
    private const int BackupFormatVersion = 1;

    internal sealed record BackupPage(string Slug, string Title, ImageInput Background, Marker[] Placements);
    internal sealed record PageBackup(int Version, BackupPage Page, string Sha256);

    public async Task<PageBackup?> ExportBackupAsync(string slug, CancellationToken token)
    {
        GraphicPage? source = await database.Set<GraphicPage>().AsNoTracking()
            .SingleOrDefaultAsync(page => page.Slug == slug, token);
        if (source is null)
        {
            return null;
        }

        BackupPage page = new(source.Slug, source.Title, new ImageInput(source.MediaType, Convert.ToBase64String(source.Background)),
            JsonSerializer.Deserialize<Marker[]>(source.Layout, Json)!);
        return new PageBackup(BackupFormatVersion, page, Convert.ToHexString(Hash(page)));
    }

    public Task<OperationResult> RestoreBackupAsync(string slug, int? expectedVersion, PageBackup backup, CancellationToken token)
    {
        BackupPage? page = backup.Page;
        if (backup.Version != BackupFormatVersion || page is null || page.Slug != slug
            || page.Background is not { MediaType: not null, Base64: not null }
            || backup.Sha256 is not { Length: 64 } || !backup.Sha256.All(char.IsAsciiHexDigit)
            || !CryptographicOperations.FixedTimeEquals(Convert.FromHexString(backup.Sha256), Hash(page)))
        {
            return Task.FromResult(OperationResult.Invalid);
        }
        return SaveAsync(slug, new PageInput(page.Title, expectedVersion, page.Background, page.Placements), token);
    }

    private static byte[] Hash(BackupPage page) => SHA256.HashData(JsonSerializer.SerializeToUtf8Bytes(page, Json));
}

using Scada.Server.Modules.ConfigVersions.Snapshots;
using System.Globalization;
using System.IO.Compression;
using System.Security.Cryptography;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Site;

namespace Scada.Server.Modules.ConfigVersions.ProjectFiles;

/// <summary>
/// 專案檔：把一個設定版本連同平面圖存成 ZIP，供另一台主機匯入成版本後退回。內容只在記憶體中檢查，不解壓到磁碟；
/// 清單以外的項目、檢查碼不符、缺少資料表或圖檔時整份拒絕。攝影機密碼只在設定專案檔密碼時加密帶出。
/// </summary>
internal sealed class ProjectFile(ScadaDbContext database, ProjectPasswords passwords)
{
    public const long MaxBytes = 1024L * 1024 * 1024;
    private const int MaxContentBytes = 200 * 1024 * 1024;
    private const int MaxManifestBytes = 1024 * 1024;
    private const string Format = "scada-project";
    /// <summary>格式 1 使用改名前的資料表與欄位名稱；格式 2 起使用目前名稱，舊軟體會拒絕匯入。</summary>
    private const int FormatVersion = 2;
    private const string ManifestEntry = "manifest.json";
    private const string ContentEntry = "content.json";
    private const string PasswordsEntry = "camera-passwords.json";
    private const int MaxPasswordsBytes = 10 * 1024 * 1024;
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { WriteIndented = true };

    internal sealed record Manifest(string? Format, int FormatVersion, string? Name, string? Note, string? SavedBy,
        DateTime SavedAt, string? Structure, string? ContentSha256, Plan[]? Plans);

    internal sealed record Plan(Guid Id, string? Name, string? Sha256);

    /// <summary>CameraPasswords 為仍以專案檔密碼加密的攝影機密碼，沒有帶出時為 null。</summary>
    internal sealed record Contents(Manifest Manifest, string Content, byte[] ContentHash, SitePlan[] Plans, byte[]? CameraPasswords);

    internal sealed record ExportInput(string? Password);

    private static string PlanEntry(Guid id) => $"plans/{id}";

    /// <summary>檢查匯出時設定的專案檔密碼；版本不存在時為 null。</summary>
    public async Task<ValidationFailure?> ValidateAsync(Guid versionId, string? password, CancellationToken token)
    {
        bool[] saved = await database.Set<ConfigVersion>().Where(item => item.Id == versionId)
            .Select(item => item.CameraPasswords != null).ToArrayAsync(token);
        if (saved.Length == 0)
        {
            return null;
        }

        ValidationFailure failure = new();
        if (password is not { Length: >= ProjectPasswords.MinLength and <= ProjectPasswords.MaxLength })
        {
            failure.Add("password", $"專案檔密碼須為 {ProjectPasswords.MinLength} 到 {ProjectPasswords.MaxLength} 個字元");
        }

        if (!saved[0])
        {
            failure.Add("password", "這份存檔是較早儲存的，沒有攝影機密碼；請重新存檔再匯出。");
        }

        return failure;
    }

    /// <summary>寫成暫存檔後回傳可讀取的串流，關閉時自動刪除；版本不存在時為 null。</summary>
    public async Task<(string Name, Stream File)?> WriteAsync(Guid versionId, string? password, CancellationToken token)
    {
        ConfigVersion? version = await database.Set<ConfigVersion>().AsNoTracking()
            .SingleOrDefaultAsync(item => item.Id == versionId, token);
        if (version is null)
        {
            return null;
        }

        FileStream file = new(Path.Combine(Path.GetTempPath(), Path.GetRandomFileName()), FileMode.CreateNew,
            FileAccess.ReadWrite, FileShare.None, 81920, FileOptions.DeleteOnClose | FileOptions.Asynchronous);
        try
        {
            await WriteAsync(file, version, password, token);
            file.Position = 0;
        }
        catch
        {
            await file.DisposeAsync();
            throw;
        }

        string date = version.SavedAt.ToString("yyyyMMdd", CultureInfo.InvariantCulture);
        string name = string.Join('_', version.Name.Split(Path.GetInvalidFileNameChars()));
        return ($"SCADA專案-{name}-{date}.zip", file);
    }

    private async Task WriteAsync(FileStream file, ConfigVersion version, string? password, CancellationToken token)
    {
        await using ZipArchive archive = new(file, ZipArchiveMode.Create, leaveOpen: true);
        byte[] content = JsonSerializer.SerializeToUtf8Bytes(JsonElement.Parse(version.Content));
        await AddAsync(archive, ContentEntry, content, CompressionLevel.Optimal, token);
        if (password is not null && version.CameraPasswords is { } stored)
        {
            byte[] protectedPasswords = passwords.Seal(stored, password, SHA256.HashData(content));
            await AddAsync(archive, PasswordsEntry, protectedPasswords, CompressionLevel.NoCompression, token);
        }

        List<Plan> plans = [];
        Guid[] used = await database.Set<ConfigVersionPlan>().Where(item => item.VersionId == version.Id)
            .Select(item => item.PlanId).ToArrayAsync(token);
        foreach (Guid id in used)
        {
            // 一次只讀一張，避免全部圖檔同時在記憶體
            SitePlan plan = await database.Set<SitePlan>().AsNoTracking().SingleAsync(item => item.Id == id, token);
            await AddAsync(archive, PlanEntry(id), plan.Content, CompressionLevel.NoCompression, token);
            plans.Add(new Plan(id, plan.Name, Hash(plan.Content)));
        }

        Manifest manifest = new(Format, FormatVersion, version.Name, version.Note, version.SavedBy, version.SavedAt,
            version.Structure, Hash(content), [.. plans]);
        await AddAsync(archive, ManifestEntry, JsonSerializer.SerializeToUtf8Bytes(manifest, Json), CompressionLevel.Optimal, token);
    }

    /// <summary>讀取並檢查專案檔；不是專案檔、損壞或內容不完整時為 null。structure 為目前軟體的設定結構版號。</summary>
    public static async Task<Contents?> ReadAsync(Stream stream, string structure, DateTimeOffset now, CancellationToken token)
    {
        try
        {
            await using ZipArchive archive = new(stream, ZipArchiveMode.Read);
            byte[] manifestBytes = await ReadAsync(archive, ManifestEntry, MaxManifestBytes, token);
            if (JsonSerializer.Deserialize<Manifest>(manifestBytes, Json) is not
                { Format: Format, FormatVersion: >= 1 and <= FormatVersion, Name.Length: > 0, Structure: not null, Plans: { } plans } manifest)
            {
                return null;
            }

            HashSet<string> expected = [ManifestEntry, ContentEntry, .. plans.Select(plan => PlanEntry(plan.Id))];
            bool hasPasswords = archive.GetEntry(PasswordsEntry) is not null;
            if (hasPasswords)
            {
                expected.Add(PasswordsEntry);
            }

            if (archive.Entries.Count != expected.Count || !archive.Entries.All(entry => expected.Contains(entry.FullName)))
            {
                return null;
            }

            byte[] content = await ReadAsync(archive, ContentEntry, MaxContentBytes, token);
            if (Hash(content) != manifest.ContentSha256)
            {
                return null;
            }

            // 攝影機密碼綁定原始內容，雜湊須在換名稱之前算好
            byte[] contentHash = SHA256.HashData(content);
            if (manifest.FormatVersion == 1)
            {
                content = Format1Content.Upgrade(content);
            }

            if (PlansOf(content, manifest.Structure == structure) is not { } used || !used.SetEquals(plans.Select(plan => plan.Id)))
            {
                return null;
            }

            List<SitePlan> images = [];
            foreach (Plan plan in plans)
            {
                byte[] image = await ReadAsync(archive, PlanEntry(plan.Id), PlanImage.MaxBytes, token);
                if (Hash(image) != plan.Sha256 || PlanImage.Read(image) is not { } read)
                {
                    return null;
                }

                images.Add(new SitePlan(plan.Id, plan.Name is { Length: > 0 and <= 255 } name ? name : "plan", read.MediaType,
                    read.Width, read.Height, image, now));
            }

            return new Contents(manifest, System.Text.Encoding.UTF8.GetString(content), contentHash, [.. images],
                hasPasswords ? await ReadAsync(archive, PasswordsEntry, MaxPasswordsBytes, token) : null);
        }
        catch (Exception error) when (error is InvalidDataException or JsonException or EndOfStreamException
            or ArgumentOutOfRangeException)
        {
            // 檔案損壞時，上傳串流在定位超出檔尾會丟出 ArgumentOutOfRangeException
            return null;
        }
    }

    /// <summary>
    /// 回傳頁面用到的平面圖，格式不符時為 null。同一結構的內容須剛好包含每張設定資料表；不同結構的只要求必要的資料表，
    /// 能否套用由 <see cref="ConfigSnapshot.IncompatibleAsync"/> 判斷。
    /// </summary>
    private static HashSet<Guid>? PlansOf(byte[] content, bool sameStructure)
    {
        using JsonDocument document = JsonDocument.Parse(content);
        if (document.RootElement.ValueKind != JsonValueKind.Object
            || !HasTables([.. document.RootElement.EnumerateObject().Select(table => table.Name)], sameStructure)
            || document.RootElement.EnumerateObject().Any(table => table.Value.ValueKind != JsonValueKind.Array
                || table.Value.EnumerateArray().Any(row => row.ValueKind != JsonValueKind.Object)))
        {
            return null;
        }

        HashSet<Guid> used = [];
        foreach (JsonElement page in document.RootElement.GetProperty("scada_site_pages").EnumerateArray())
        {
            if (!page.TryGetProperty("plan_id", out JsonElement plan) || plan.ValueKind == JsonValueKind.Null)
            {
                continue;
            }

            if (plan.ValueKind != JsonValueKind.String || !plan.TryGetGuid(out Guid id))
            {
                return null;
            }

            used.Add(id);
        }

        return used;
    }

    private static bool HasTables(string[] tables, bool sameStructure) => sameStructure
        ? tables.Order().SequenceEqual(ConfigTables.Included.Order())
        : ConfigTables.Essential.All(tables.Contains);

    private static async Task AddAsync(ZipArchive archive, string name, byte[] content, CompressionLevel level,
        CancellationToken token)
    {
        await using Stream entry = await archive.CreateEntry(name, level).OpenAsync(token);
        await entry.WriteAsync(content, token);
    }

    /// <summary>讀出一個項目；實際解開的大小超過上限就停止，不信任檔案自稱的大小。</summary>
    private static async Task<byte[]> ReadAsync(ZipArchive archive, string name, int limit, CancellationToken token)
    {
        ZipArchiveEntry entry = archive.GetEntry(name) ?? throw new InvalidDataException($"Missing {name}.");
        await using Stream source = await entry.OpenAsync(token);
        using MemoryStream content = new();
        byte[] buffer = new byte[81920];
        int read;
        while ((read = await source.ReadAsync(buffer, token)) > 0)
        {
            if (content.Length + read > limit)
            {
                throw new InvalidDataException($"{name} is too large.");
            }

            content.Write(buffer, 0, read);
        }

        return content.ToArray();
    }

    private static string Hash(byte[] content) => Convert.ToHexStringLower(SHA256.HashData(content));
}

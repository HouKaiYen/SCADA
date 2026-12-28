using System.IO.Compression;
using System.Security.Cryptography;
using System.Text.Json;
using Scada.Server.Modules.ConfigVersions.ProjectFiles;

namespace Scada.Server.Tests.ConfigVersions;

/// <summary>組出指定格式版號的專案檔，模擬舊版軟體匯出的檔案。</summary>
internal static class ProjectArchive
{
    public static MemoryStream Create(int version, byte[] content, string contentHash,
        IReadOnlyList<(Guid Id, string Name, byte[] Content)> plans, byte[]? cameraPasswords = null)
    {
        MemoryStream file = new();
        using (ZipArchive archive = new(file, ZipArchiveMode.Create, leaveOpen: true))
        {
            Add(archive, "manifest.json", JsonSerializer.SerializeToUtf8Bytes(new ProjectFile.Manifest("scada-project", version,
                "存檔", null, "admin", DateTime.UnixEpoch, "before", contentHash, [.. plans.Select(plan =>
                    new ProjectFile.Plan(plan.Id, plan.Name, Convert.ToHexStringLower(SHA256.HashData(plan.Content))))]),
                JsonSerializerOptions.Web));
            Add(archive, "content.json", content);
            foreach ((Guid id, string _, byte[] image) in plans)
            {
                Add(archive, $"plans/{id}", image);
            }

            if (cameraPasswords is not null)
            {
                Add(archive, "camera-passwords.json", cameraPasswords);
            }
        }

        file.Position = 0;
        return file;
    }

    private static void Add(ZipArchive archive, string name, byte[] content)
    {
        using Stream entry = archive.CreateEntry(name).Open();
        entry.Write(content);
    }
}

using System.IO.Compression;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.DataProtection;
using Scada.Server.Modules.Cameras;
using Scada.Server.Modules.ConfigVersions.ProjectFiles;

namespace Scada.Server.Tests.ConfigVersions;

/// <summary>專案檔格式 2；改名前匯出的格式 1 在匯入時換成目前的資料表與欄位名稱。</summary>
public sealed class ProjectFileFormatTests
{
    private const string PlanId = "10000000-0000-0000-0000-000000000001";
    private const string Password = "project-password";

    private const string OldContent = $$"""
        {"site_pages":[{"id":"20000000-0000-0000-0000-000000000001","plan_id":"{{PlanId}}"}],
         "site_configuration":[{"name":"案場"}],
         "alarm_reactions":[{"level":"重大"}],
         "scada_points":[],"scada_alarm_rules":[],
         "scada_managed_schedules":[{"Id":"a","Draft":{"Id":1,"Name":"內層"},"EffectiveAt":null}],
         "scada_equipment_interlock_rules":[{"Name":"連動","DefinitionJson":{"PointId":1},"RunVersion":12345678901234567}],
         "scada_automation_settings":[{"Paused":true}]}
        """;

    private const string NewContent = $$"""
        {"scada_site_pages":[{"id":"20000000-0000-0000-0000-000000000001","plan_id":"{{PlanId}}"}],
         "scada_site_configuration":[{"name":"案場"}],
         "scada_alarm_reactions":[{"level":"重大"}],
         "scada_points":[],"scada_alarm_rules":[],
         "scada_managed_schedules":[{"id":"a","draft":{"Id":1,"Name":"內層"},"effective_at":null}],
         "scada_equipment_interlock_rules":[{"name":"連動","definition_json":{"PointId":1},"run_version":12345678901234567}],
         "scada_automation_settings":[{"paused":true}]}
        """;

    private static readonly byte[] Image = Convert.FromBase64String(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==");

    private static readonly CameraSecrets Secrets = new(new EphemeralDataProtectionProvider());

    [Fact]
    public async Task FormatOneFileIsImportedWithCurrentNamesPlansAndCameraPasswords()
    {
        ProjectPasswords passwords = new(Secrets);
        byte[] original = Encoding.UTF8.GetBytes(OldContent);
        byte[] cameraPasswords = passwords.Seal(JsonSerializer.Serialize(new Dictionary<string, string>
        {
            ["scada_cameras:a"] = Secrets.Protect("camera-secret")
        }), Password, SHA256.HashData(original));

        ProjectFile.Contents? contents = await ReadAsync(Archive(1, original, Hash(original), cameraPasswords));

        Assert.NotNull(contents);
        AssertSameJson(NewContent, contents.Content);
        // 攝影機密碼綁定原始內容，轉換後仍須解得開
        Assert.Equal(SHA256.HashData(original), contents.ContentHash);
        string opened = passwords.Open(contents.CameraPasswords!, Password, contents.ContentHash)!;
        Assert.Equal("camera-secret", Secrets.Reveal(JsonSerializer.Deserialize<Dictionary<string, string>>(opened)!["scada_cameras:a"]));
        Assert.Equal(Guid.Parse(PlanId), Assert.Single(contents.Plans).Id);
    }

    [Fact]
    public async Task FormatTwoFileIsImportedUnchanged()
    {
        byte[] content = Encoding.UTF8.GetBytes(NewContent);

        ProjectFile.Contents? contents = await ReadAsync(Archive(2, content, Hash(content)));

        Assert.Equal(NewContent, contents?.Content);
    }

    [Fact]
    public async Task FormatOneFileWithWrongChecksumIsRejected() =>
        Assert.Null(await ReadAsync(Archive(1, Encoding.UTF8.GetBytes(OldContent), Hash([1]))));

    [Theory]
    [InlineData("site_pages")]
    [InlineData("scada_points")]
    [InlineData("scada_alarm_rules")]
    public async Task FormatOneFileMissingAnEssentialTableIsRejected(string table)
    {
        byte[] content = Encoding.UTF8.GetBytes(OldContent.Replace($"\"{table}\"", "\"other\"", StringComparison.Ordinal));

        Assert.Null(await ReadAsync(Archive(1, content, Hash(content))));
    }

    [Theory]
    [InlineData(0)]
    [InlineData(3)]
    public async Task UnknownFormatIsRejected(int version)
    {
        byte[] content = Encoding.UTF8.GetBytes(NewContent);

        Assert.Null(await ReadAsync(Archive(version, content, Hash(content))));
    }

    private static void AssertSameJson(string expected, string actual) =>
        Assert.True(JsonElement.DeepEquals(JsonElement.Parse(expected), JsonElement.Parse(actual)), actual);

    private static Task<ProjectFile.Contents?> ReadAsync(MemoryStream file) =>
        ProjectFile.ReadAsync(file, "current", DateTimeOffset.UnixEpoch, default);

    private static string Hash(byte[] content) => Convert.ToHexStringLower(SHA256.HashData(content));

    private static MemoryStream Archive(int version, byte[] content, string contentHash, byte[]? cameraPasswords = null)
    {
        MemoryStream file = new();
        using (ZipArchive archive = new(file, ZipArchiveMode.Create, leaveOpen: true))
        {
            Add(archive, "manifest.json", JsonSerializer.SerializeToUtf8Bytes(new ProjectFile.Manifest("scada-project", version,
                "存檔", null, "admin", DateTime.UnixEpoch, "before", contentHash,
                [new ProjectFile.Plan(Guid.Parse(PlanId), "一樓", Hash(Image))]), JsonSerializerOptions.Web));
            Add(archive, "content.json", content);
            Add(archive, $"plans/{PlanId}", Image);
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

using System.Security.Cryptography;
using System.Text.Json;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Scada.Server.Database;
using Scada.Server.Modules;
using Scada.Server.Modules.Cameras;
using Scada.Server.Modules.Cameras.ElevatorCameras;
using Scada.Server.Modules.ConfigVersions.ProjectFiles;
using Scada.Server.Modules.ConfigVersions.Versions;
using Scada.Server.Modules.Site;
using Scada.Server.Tests.Alarms;
using Scada.Server.Tests.Database;
using Naming = Scada.Server.Tests.Database.DatabaseNamingMigrationPostgresTests;

namespace Scada.Server.Tests.ConfigVersions;

/// <summary>改名前匯出的格式 1 專案檔，在更新後的另一台電腦匯入並還原。</summary>
public sealed class ProjectFileImportPostgresTests
{
    private const string Password = "project-password";

    [SkippableFact]
    public async Task FormatOneFileRestoresSettingsPlansAndCameraPasswords()
    {
        // 舊主機：改名前的資料庫與舊版的存檔
        await using TemporaryDatabase source = await TemporaryDatabase.CreateAsync(Naming.BeforeMigration);
        await using ScadaDbContext old = source.Open();
        CameraSecrets oldSecrets = new(new EphemeralDataProtectionProvider());
        string content = await Naming.SeedVersionAsync(old, oldSecrets.Protect("camera-secret"), oldSecrets.Protect("elevator-secret"));
        string stored = await Naming.ScalarAsync(old, "SELECT camera_passwords::text AS \"Value\" FROM scada_config_versions");
        (Guid, string, byte[])[] plans = [(Guid.Parse("10000000-0000-0000-0000-000000000001"), "一樓",
            Convert.FromHexString(await Naming.ScalarAsync(old, "SELECT encode(content, 'hex') AS \"Value\" FROM site_plans")))];
        byte[] exported = JsonSerializer.SerializeToUtf8Bytes(JsonElement.Parse(content));
        byte[] sealedPasswords = new ProjectPasswords(oldSecrets).Seal(stored, Password, SHA256.HashData(exported));
        using MemoryStream file = ProjectArchive.Create(1, exported,
            Convert.ToHexStringLower(SHA256.HashData(exported)), plans, sealedPasswords);
        await old.Database.MigrateAsync();

        // 新主機：更新後的空白資料庫，使用自己的金鑰
        await using TemporaryDatabase target = await TemporaryDatabase.CreateAsync();
        ServiceCollection services = ModuleServices.Create(target, new NoRealtimeUpdates());
        services.AddSingleton<IDataProtectionProvider>(new EphemeralDataProtectionProvider());
        await using ServiceProvider provider = services.BuildServiceProvider();
        Guid imported = Guid.Empty;
        await using (AsyncServiceScope scope = provider.CreateAsyncScope())
        {
            OperationResult result = await scope.ServiceProvider.GetRequiredService<ConfigVersionService>()
                .ImportAsync(new(file, Password, false), "admin", id => imported = id, default);
            Assert.Equal(OperationStatus.Created, result.Status);
        }

        await using (AsyncServiceScope scope = provider.CreateAsyncScope())
        {
            OperationResult result = await scope.ServiceProvider.GetRequiredService<ConfigVersionService>()
                .RestoreAsync(new(imported), "admin", default);
            Assert.Equal(OperationStatus.Completed, result.Status);
        }

        await using ScadaDbContext restored = target.Open();
        Assert.Equal(await Naming.SettingsAsync(old, "protected_password"),
            await Naming.SettingsAsync(restored, "protected_password"));
        SitePlan plan = await restored.Set<SitePlan>().SingleAsync();
        Assert.Equal(plans[0].Item3, plan.Content);
        CameraSecrets secrets = provider.GetRequiredService<CameraSecrets>();
        Assert.Equal("camera-secret", secrets.Reveal((await restored.Set<Camera>().SingleAsync()).Source.ProtectedPassword));
        Assert.Equal("elevator-secret", secrets.Reveal((await restored.Set<ElevatorCamera>().SingleAsync()).Source.ProtectedPassword));
    }
}

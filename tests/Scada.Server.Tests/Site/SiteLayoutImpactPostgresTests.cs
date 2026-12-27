using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Scada.Server.Database;
using Scada.Server.Modules;
using Scada.Server.Modules.Cameras;
using Scada.Server.Modules.ConfigVersions;
using Scada.Server.Modules.Site;
using Scada.Server.Modules.Site.Configuration;
using Scada.Server.Tests.Equipment;

namespace Scada.Server.Tests.Site;

/// <summary>取消使用頁面前列出會一併刪除的版面；清除舊圖檔時保留設定版本使用的圖。</summary>
public sealed class SiteLayoutImpactPostgresTests
{
    [SkippableFact]
    public async Task RemovedPagesListGraphicAndCameraLayoutsAndKeepVersionedPlans()
    {
        await using RemovalFixture fixture = await RemovalFixture.CreateAsync();
        Guid versioned = Guid.NewGuid();
        Guid stale = Guid.NewGuid();
        int revision;
        await using (ScadaDbContext database = fixture.Open())
        {
            // 二樓只有攝影機
            database.Add(new Camera
            { Id = Guid.NewGuid(), PageId = RemovalFixture.Floor2, Number = 1, Name = "大廳", FieldOfView = 90 });
            DateTimeOffset old = DateTimeOffset.UtcNow.AddDays(-2);
            database.Add(new SitePlan(versioned, "版本圖", "image/png", 1, 1, [1], old));
            database.Add(new SitePlan(stale, "舊圖", "image/png", 1, 1, [2], old));
            ConfigVersion version = new()
            {
                Id = Guid.NewGuid(),
                Name = "版本",
                Kind = ConfigVersion.Manual,
                SavedBy = "test",
                SavedAt = DateTime.UtcNow,
                Structure = "{}"
            };
            database.Add(version);
            await database.SaveChangesAsync();
            database.Add(new ConfigVersionPlan(version.Id, versioned));
            await database.SaveChangesAsync();
            revision = (await database.Set<SiteConfiguration>().AsNoTracking().SingleAsync()).Revision;
        }
        SiteConfigurationService.PageInput[] pages = [new(RemovalFixture.Floor1, "一樓"), new(RemovalFixture.Floor2, "二樓")];
        SiteConfigurationService.SubsystemInput[] subsystems =
        [
            new("hvac", true, [RemovalFixture.Floor1, RemovalFixture.Floor2]),
            new("power", false, [])
        ];

        // 電力停用：其版面取消使用，空調與二樓攝影機保留
        OperationResult blocked = await SaveAsync(fixture, new(revision, pages, subsystems));
        ConflictInfo conflict = Assert.IsType<ConflictInfo>(blocked.Data);
        Assert.Equal("layoutsInUse", conflict.Code);
        Assert.Equal([("power", RemovalFixture.Floor1)], Layouts(conflict));

        // 刪除二樓頁面：攝影機跟著頁面一起列出
        OperationResult removed = await SaveAsync(fixture, new(revision, [pages[0]],
            [new("hvac", true, [RemovalFixture.Floor1]), new("power", true, [RemovalFixture.Floor1])]));
        Assert.Equal([(CameraSubsystem, RemovalFixture.Floor2)], Layouts(Assert.IsType<ConflictInfo>(removed.Data)));

        OperationResult saved = await SaveAsync(fixture, new(revision, pages, subsystems, true));
        Assert.Equal(OperationStatus.Completed, saved.Status);
        await using ScadaDbContext verify = fixture.Open();
        Assert.Equal([versioned], await verify.Set<SitePlan>().Select(plan => plan.Id).ToArrayAsync());
    }

    private const string CameraSubsystem = "surveillance";

    private static (string, Guid)[] Layouts(ConflictInfo conflict) =>
    [
        .. System.Text.Json.JsonSerializer.SerializeToElement(conflict.Layouts).EnumerateArray()
            .Select(layout => (layout.GetProperty("SubsystemId").GetString()!, layout.GetProperty("PageId").GetGuid()))
    ];

    private static async Task<OperationResult> SaveAsync(RemovalFixture fixture, SiteConfigurationService.Edit input)
    {
        await using AsyncServiceScope scope = fixture.Scope();
        return await scope.ServiceProvider.GetRequiredService<SiteConfigurationService>()
            .SaveAsync(input, CancellationToken.None);
    }
}

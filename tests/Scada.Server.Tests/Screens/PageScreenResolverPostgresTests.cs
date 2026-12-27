using Scada.Server.Modules.Equipment.Items;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Screens.Resolvers;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Tests.Database;
using Scada.Server.Database;
using Scada.Server.Modules.Equipment;
using Scada.Server.Modules.Points;
using Scada.Server.Modules.Screens;
using Scada.Server.Modules.Site;

namespace Scada.Server.Tests.Screens;

/// <summary>
/// 子系統頁面畫面的點位集合。需要 PostgreSQL：設定 SCADA_SITE_TEST_CONNECTION 時執行（專用測試資料庫）。
/// </summary>
public sealed class PageScreenResolverPostgresTests
{
    [SkippableFact]
    public async Task PagePointsAreThePointsOfEquipmentOnThatSubsystemPage()
    {
        string? connection = Environment.GetEnvironmentVariable("SCADA_SITE_TEST_CONNECTION");
        Assert.False(connection is null && Environment.GetEnvironmentVariable("CI") == "true",
            "CI 未設定 SCADA_SITE_TEST_CONNECTION，PostgreSQL 情境不得略過。");
        Skip.If(connection is null, "未設定 SCADA_SITE_TEST_CONNECTION，略過 PostgreSQL 情境。");
        await using ScadaDbContext database = new(new DbContextOptionsBuilder<ScadaDbContext>().UseNpgsql(connection).Options);
        await SharedDatabase.MigrateAsync(database);

        Guid page = Guid.NewGuid(), other = Guid.NewGuid(), device = Guid.NewGuid();
        string subsystem = $"t{Guid.NewGuid():N}"[..12], neighbour = $"t{Guid.NewGuid():N}"[..12];
        Guid onPage = Guid.NewGuid(), otherPage = Guid.NewGuid(), otherSubsystem = Guid.NewGuid(), loose = Guid.NewGuid();
        database.AddRange(new SitePage(page, $"P{page:N}"[..12], 0), new SitePage(other, $"P{other:N}"[..12], 0));
        database.AddRange(new SiteSubsystem(subsystem, true), new SiteSubsystem(neighbour, true));
        database.AddRange(new SiteSubsystemPage(subsystem, page), new SiteSubsystemPage(subsystem, other),
            new SiteSubsystemPage(neighbour, page));
        database.Add(new Device(device, "ventilation", "Fixture module", "simulation"));
        database.AddRange(new Point(onPage, device, "a", true, true), new Point(otherPage, device, "b", true, true),
            new Point(otherSubsystem, device, "c", true, true), new Point(loose, device, "d", true, true));
        Guid first = Guid.NewGuid(), second = Guid.NewGuid(), third = Guid.NewGuid();
        database.AddRange(
            new EquipmentItem { Id = first, Name = "A", SubsystemId = subsystem, PageId = page },
            new EquipmentItem { Id = second, Name = "B", SubsystemId = subsystem, PageId = other },
            new EquipmentItem { Id = third, Name = "C", SubsystemId = neighbour, PageId = page });
        await database.SaveChangesAsync();
        database.AddRange(
            new EquipmentPoint { PointId = onPage, EquipmentId = first, DisplayOrder = 0 },
            new EquipmentPoint { PointId = otherPage, EquipmentId = second, DisplayOrder = 0 },
            new EquipmentPoint { PointId = otherSubsystem, EquipmentId = third, DisplayOrder = 0 });
        await database.SaveChangesAsync();

        PageScreenResolver resolver = new(database, new PageContentReader(database), new RoleAccess(database, new EquipmentAccessScope(database), new SiteAccessScope(database)));

        Assert.True(resolver.Handles($"page:{subsystem}:{page}"));
        Assert.False(resolver.Handles("energy:electric"));
        Assert.Equal([onPage], (await resolver.PointsAsync($"page:{subsystem}:{page}", null, CancellationToken.None))!);
        Assert.Null(await resolver.PointsAsync($"page:{subsystem}:{Guid.NewGuid()}", null, CancellationToken.None));
        Assert.Null(await resolver.PointsAsync("page:bad", null, CancellationToken.None));
    }
}

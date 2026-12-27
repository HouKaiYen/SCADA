using Scada.Server.Modules.Equipment.Items;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Screens.Resolvers;
using System.Security.Claims;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Tests.Database;
using Scada.Server.Database;
using Scada.Server.Modules.Equipment;
using Scada.Server.Modules.Points;
using Scada.Server.Modules.Screens;
using Scada.Server.Modules.Site;

namespace Scada.Server.Tests.Screens;

/// <summary>
/// 整個子系統的畫面。需要 PostgreSQL：設定 SCADA_SITE_TEST_CONNECTION 時執行（專用測試資料庫）。
/// </summary>
public sealed class SubsystemScreenResolverPostgresTests
{
    [SkippableFact]
    public async Task SubsystemScreenHoldsEquipmentOfEveryPageButNotOtherSubsystems()
    {
        string? connection = Environment.GetEnvironmentVariable("SCADA_SITE_TEST_CONNECTION");
        Assert.False(connection is null && Environment.GetEnvironmentVariable("CI") == "true",
            "CI 未設定 SCADA_SITE_TEST_CONNECTION，PostgreSQL 情境不得略過。");
        Skip.If(connection is null, "未設定 SCADA_SITE_TEST_CONNECTION，略過 PostgreSQL 情境。");
        await using ScadaDbContext database = new(new DbContextOptionsBuilder<ScadaDbContext>().UseNpgsql(connection).Options);
        await SharedDatabase.MigrateAsync(database);

        Guid lower = Guid.NewGuid(), upper = Guid.NewGuid(), device = Guid.NewGuid();
        string subsystem = $"t{Guid.NewGuid():N}"[..12], neighbour = $"t{Guid.NewGuid():N}"[..12];
        Guid first = Guid.NewGuid(), second = Guid.NewGuid(), foreign = Guid.NewGuid();
        Guid firstPoint = Guid.NewGuid(), secondPoint = Guid.NewGuid(), foreignPoint = Guid.NewGuid();
        database.AddRange(new SitePage(lower, $"P{lower:N}"[..12], 0), new SitePage(upper, $"P{upper:N}"[..12], 0));
        database.AddRange(new SiteSubsystem(subsystem, true), new SiteSubsystem(neighbour, true));
        database.AddRange(new SiteSubsystemPage(subsystem, lower), new SiteSubsystemPage(subsystem, upper),
            new SiteSubsystemPage(neighbour, lower));
        database.Add(new Device(device, "ventilation", "Fixture module", "simulation"));
        database.AddRange(new Point(firstPoint, device, "a", true, true), new Point(secondPoint, device, "b", true, true),
            new Point(foreignPoint, device, "c", true, true));
        database.AddRange(
            new EquipmentItem { Id = first, Name = "A", SubsystemId = subsystem, PageId = lower },
            new EquipmentItem { Id = second, Name = "B", SubsystemId = subsystem, PageId = upper },
            new EquipmentItem { Id = foreign, Name = "C", SubsystemId = neighbour, PageId = lower });
        await database.SaveChangesAsync();
        database.AddRange(
            new EquipmentPoint { PointId = firstPoint, EquipmentId = first, DisplayOrder = 0 },
            new EquipmentPoint { PointId = secondPoint, EquipmentId = second, DisplayOrder = 0 },
            new EquipmentPoint { PointId = foreignPoint, EquipmentId = foreign, DisplayOrder = 0 });
        await database.SaveChangesAsync();

        SubsystemScreenResolver resolver = new(database, new RoleAccess(database, new EquipmentAccessScope(database), new SiteAccessScope(database)));
        string screen = $"subsystem:{subsystem}";
        Assert.True(resolver.Handles(screen));
        Assert.False(resolver.Handles($"page:{subsystem}:{lower}"));

        PageContent? content = await resolver.ContentAsync(screen, null, default);
        Assert.NotNull(content);
        Assert.Equal(new[] { first, second }.Order(), content.Equipment.Order());
        Assert.Equal(new[] { firstPoint, secondPoint }.Order(), content.PointIds().Order());

        // 訪客只含開放的子系統；不存在的子系統沒有畫面
        Assert.Empty((await resolver.ContentAsync(screen, [neighbour], default))!.Equipment);
        Assert.Null(await resolver.ContentAsync("subsystem:none", null, default));
        // 沒有查看權限的帳號
        ClaimsPrincipal stranger = new(new ClaimsIdentity([new Claim(ClaimTypes.Name, $"nobody-{Guid.NewGuid():N}")], "test"));
        Assert.False(await resolver.CanViewAsync(stranger, screen, default));
    }
}

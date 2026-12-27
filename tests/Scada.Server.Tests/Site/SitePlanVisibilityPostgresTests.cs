using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Site;
using Scada.Server.Modules.Site.Plans;
using Scada.Server.Tests.Equipment;

namespace Scada.Server.Tests.Site;

/// <summary>平面圖的查看範圍：訪客只看開放子系統用到的圖，帳號另外可看尚未掛上的圖。</summary>
public sealed class SitePlanVisibilityPostgresTests
{
    [SkippableFact]
    public async Task PlansAreVisibleOnlyWithinTheViewersSubsystems()
    {
        await using RemovalFixture fixture = await RemovalFixture.CreateAsync();
        await using ScadaDbContext database = fixture.Open();
        Guid used = Guid.NewGuid();
        Guid unused = Guid.NewGuid();
        database.Add(new SitePlan(used, "使用中", "image/png", 1, 1, [1], DateTimeOffset.UtcNow));
        database.Add(new SitePlan(unused, "未掛上", "image/png", 1, 1, [2], DateTimeOffset.UtcNow));
        await database.SaveChangesAsync();
        // 二樓只屬於 hvac
        await database.Set<SitePage>().Where(page => page.Id == RemovalFixture.Floor2)
            .ExecuteUpdateAsync(set => set.SetProperty(page => page.PlanId, used));
        SitePlanService plans = new(database, TimeProvider.System);

        async Task<bool> SeesAsync(Guid id, string[]? visible, bool visitor) =>
            await plans.FindVisibleAsync(id, visible, visitor, default) is not null;

        foreach (bool visitor in new[] { false, true })
        {
            Assert.True(await SeesAsync(used, ["hvac"], visitor));
            Assert.False(await SeesAsync(used, ["power"], visitor));
            Assert.True(await SeesAsync(used, null, visitor));
        }

        Assert.True(await SeesAsync(unused, ["power"], visitor: false));
        Assert.False(await SeesAsync(unused, ["power"], visitor: true));
    }
}

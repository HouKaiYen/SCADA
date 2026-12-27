using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Microsoft.Extensions.DependencyInjection;
using Scada.Server.Database;
using Scada.Server.Modules.Alarms;
using Scada.Server.Modules.Alarms.Detection;
using Scada.Server.Modules.Equipment;

namespace Scada.Server.Tests.Equipment;

/// <summary>依點位警報設定重建規則：群組成員併入群組規則，沒有群組的寫成單點規則。</summary>
public sealed class PointAlarmSyncPostgresTests
{
    [SkippableFact]
    public async Task GroupMembersBecomeGroupSourcesAndOtherPointsKeepTheirOwnRule()
    {
        await using RemovalFixture fixture = await RemovalFixture.CreateAsync();
        await using ScadaDbContext database = fixture.Open();
        database.Add(new PointAlarm(fixture.Point, true, "on", null, "高溫", 1, false));
        await database.SaveChangesAsync();

        await SyncAsync(fixture);

        // 成員併入群組：單點規則移除、發生中事件復歸，群組分類為成員的子系統
        Assert.False(await database.Set<AlarmRule>().AnyAsync(rule => rule.Id == fixture.OriginRule));
        Assert.NotNull((await database.Set<AlarmEvent>().AsNoTracking().SingleAsync()).RecoveredAt);
        AlarmSource grouped = await database.Set<AlarmSource>().AsNoTracking()
            .SingleAsync(source => source.RuleId == fixture.GroupRule);
        Assert.Equal((fixture.Point, "equals", 1d), (grouped.PointId, grouped.Condition, grouped.ActiveValue));

        await database.Set<AlarmGroupMember>().ExecuteDeleteAsync();
        await SyncAsync(fixture);

        AlarmRule own = await database.Set<AlarmRule>().AsNoTracking().SingleAsync(rule => rule.OriginPointId == fixture.Point);
        Assert.Equal(("高溫", "hvac", 1, $"/monitoring/subsystems/hvac?page={RemovalFixture.Floor1}"),
            (own.Name, own.Category, own.Priority, own.PagePath));
        Assert.Equal(1, await database.Set<AlarmSource>().CountAsync(source => source.RuleId == own.Id));
    }

    private static async Task SyncAsync(RemovalFixture fixture)
    {
        await using AsyncServiceScope scope = fixture.Scope();
        await using ScadaDbContext database = scope.ServiceProvider.GetRequiredService<ScadaDbContext>();
        await using IDbContextTransaction transaction = await database.Database.BeginTransactionAsync();
        await scope.ServiceProvider.GetRequiredService<IPointAlarmRules>().SyncAsync([fixture.Point], CancellationToken.None);
        await transaction.CommitAsync();
    }
}

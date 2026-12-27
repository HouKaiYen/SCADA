using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Scada.Server.Database;
using Scada.Server.Modules;
using Scada.Server.Modules.Alarms;
using Scada.Server.Modules.DataImport.PointTable;
using Scada.Server.Modules.Equipment;
using Scada.Server.Modules.Points;
using Scada.Server.Modules.Realtime;
using Scada.Server.Tests.Equipment;

namespace Scada.Server.Tests.DataImport;

/// <summary>點表匯入移除發生中警報的規則時，只在整批確定存檔後才通知操作席。</summary>
public sealed class PointTableAlarmPushPostgresTests
{
    [SkippableFact]
    public async Task PreviewDoesNotTellOperatorsTheAlarmRecovered()
    {
        await using RemovalFixture fixture = await CreateAsync();

        await ImportRemovingThePointAsync(fixture, commit: false);

        Assert.Empty(fixture.Updates.Pushed);
        Assert.Equal(0, fixture.Updates.AlarmChanges);
        await using ScadaDbContext database = fixture.Open();
        Assert.Null((await database.Set<AlarmEvent>().SingleAsync()).RecoveredAt);
    }

    [SkippableFact]
    public async Task ApplyingTellsOperatorsAfterTheImportIsSaved()
    {
        await using RemovalFixture fixture = await CreateAsync();

        int pushedBeforeCommit = await ImportRemovingThePointAsync(fixture, commit: true);

        Assert.Equal(0, pushedBeforeCommit);
        AlarmPush push = Assert.Single(fixture.Updates.Pushed);
        Assert.Equal(fixture.Event, push.Id);
        await using ScadaDbContext database = fixture.Open();
        Assert.NotNull((await database.Set<AlarmEvent>().SingleAsync()).RecoveredAt);
    }

    /// <summary>點位要有讀值設定才算設備既有的點位，移除時才會一併移除警報規則。</summary>
    private static async Task<RemovalFixture> CreateAsync()
    {
        RemovalFixture fixture = await RemovalFixture.CreateAsync();
        await using ScadaDbContext database = fixture.Open();
        Guid device = (await database.Set<Point>().SingleAsync(point => point.Id == fixture.Point)).DeviceId;
        Guid address = Guid.NewGuid();
        database.Add(new Point(address, device, "40001", true, false));
        await database.SaveChangesAsync();
        database.Add(new PointDecodingConfiguration
        {
            PointId = fixture.Point,
            Definition = """{"mode":"direct"}""",
            Sources = [new PointDecodingSource(PointDecodingSource.Value, 0, address)]
        });
        await database.SaveChangesAsync();
        return fixture;
    }

    /// <summary>在匯入的交易內發布點位（移除唯一的點位），回傳決定是否存檔前已推送的數量。</summary>
    private static async Task<int> ImportRemovingThePointAsync(RemovalFixture fixture, bool commit)
    {
        await using AsyncServiceScope scope = fixture.Scope();
        EquipmentPointService points = scope.ServiceProvider.GetRequiredService<EquipmentPointService>();
        int pushed = 0;
        await scope.ServiceProvider.GetRequiredService<PointTableService>().RunAsync([], _ =>
        {
            OperationResult result = points.PublishAsync(fixture.Equipment, new PublishInput(0, null, [], []), CancellationToken.None)
                .GetAwaiter().GetResult();
            Assert.Equal(OperationStatus.Completed, result.Status);
            pushed = fixture.Updates.Pushed.Count + fixture.Updates.AlarmChanges;
            return commit;
        }, CancellationToken.None);
        return pushed;
    }
}

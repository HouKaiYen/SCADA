using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Scada.Server.Database;
using Scada.Server.Modules;
using Scada.Server.Modules.Alarms;
using Scada.Server.Modules.Alarms.Detection;
using Scada.Server.Modules.Energy;
using Scada.Server.Modules.Equipment;
using Scada.Server.Modules.Equipment.Placements;
using Scada.Server.Modules.Graphics;

namespace Scada.Server.Tests.Equipment;

/// <summary>刪除或搬動設備時，警報規則、群組成員、需量卸載設定與版面標記要在同一筆交易內一併處理。</summary>
public sealed class EquipmentRemovalPostgresTests
{
    [SkippableFact]
    public async Task DeletingEquipmentRemovesRulesMembershipAndMarkers()
    {
        await using RemovalFixture fixture = await RemovalFixture.CreateAsync();
        await using ScadaDbContext database = fixture.Open();
        int groupRevision = (await database.Set<AlarmGroupRevision>().AsNoTracking().SingleAsync()).Revision;

        OperationResult result = await DeleteAsync(fixture);

        Assert.Equal(OperationStatus.Applied, result.Status);
        Assert.False(await database.Set<EquipmentItem>().AnyAsync());
        Assert.False(await database.Set<AlarmSource>().AnyAsync());
        Assert.False(await database.Set<AlarmGroupMember>().AnyAsync());
        Assert.Equal(groupRevision + 1, (await database.Set<AlarmGroupRevision>().AsNoTracking().SingleAsync()).Revision);
        // 點位產生的規則移除；手動規則與群組規則保留
        Assert.Equal(new[] { fixture.ManualRule, fixture.GroupRule }.Order(),
            (await database.Set<AlarmRule>().Select(rule => rule.Id).ToListAsync()).Order());
        AlarmEvent raised = await database.Set<AlarmEvent>().AsNoTracking().SingleAsync();
        Assert.Null(raised.RuleId);
        Assert.NotNull(raised.RecoveredAt);
        Assert.False(await database.Set<GraphicEquipmentMarker>().AnyAsync());
        Assert.False(await database.Set<GraphicPointMarker>().AnyAsync());
        Assert.Equal(1, fixture.Updates.AlarmChanges);
        Assert.Equal(fixture.Event, Assert.Single(fixture.Updates.Pushed).Id);
    }

    [SkippableFact]
    public async Task DemandSourceMeterCannotBeDeleted()
    {
        await using RemovalFixture fixture = await RemovalFixture.CreateAsync();
        await using ScadaDbContext database = fixture.Open();
        DemandSheddingSettings? settings = await database.Set<DemandSheddingSettings>().SingleOrDefaultAsync();
        if (settings is null)
        {
            database.Add(settings = new DemandSheddingSettings());
        }
        settings.SourceEquipmentId = fixture.Equipment;
        await database.SaveChangesAsync();

        OperationResult result = await DeleteAsync(fixture);

        Assert.Equal(OperationStatus.Conflict, result.Status);
        ConflictInfo conflict = Assert.IsType<ConflictInfo>(result.Data);
        Assert.Equal("inUse", conflict.Code);
        Assert.Equal("這個電表是需量卸載的需量來源，請先在需量卸載設定改用其他電表。", conflict.Message);
        await AssertUntouchedAsync(fixture);
    }

    [SkippableFact]
    public async Task FailureDuringDeletionRestoresEverything()
    {
        await using RemovalFixture fixture = await RemovalFixture.CreateAsync();
        await using ScadaDbContext database = fixture.Open();
        // 讓最後一步（刪除設備列）失敗，前面各模組的移除必須一起還原
        await database.Database.ExecuteSqlRawAsync("""
            CREATE FUNCTION test_reject_delete() RETURNS trigger LANGUAGE plpgsql AS
            $$ BEGIN RAISE EXCEPTION 'rejected by test'; END $$;
            CREATE TRIGGER test_reject_delete BEFORE DELETE ON scada_equipment
            FOR EACH ROW EXECUTE FUNCTION test_reject_delete();
            """);

        Exception error = await Assert.ThrowsAnyAsync<Exception>(() => DeleteAsync(fixture));

        Assert.Contains("rejected by test", error.ToString());
        await AssertUntouchedAsync(fixture);
    }

    [SkippableFact]
    public async Task MovingEquipmentRemovesTheMarkerOfTheLeftPage()
    {
        await using RemovalFixture fixture = await RemovalFixture.CreateAsync();
        await using AsyncServiceScope scope = fixture.Scope();

        OperationResult result = await scope.ServiceProvider.GetRequiredService<EquipmentService>().UpdateAsync(
            fixture.Equipment, new(0, "風機", "hvac", RemovalFixture.Floor2), CancellationToken.None);

        Assert.Equal(OperationStatus.Completed, result.Status);
        await using ScadaDbContext database = fixture.Open();
        Assert.Equal("power", (await database.Set<GraphicEquipmentMarker>().SingleAsync()).SubsystemId);
        Assert.True(await database.Set<GraphicPointMarker>().AnyAsync());
    }

    [SkippableFact]
    public async Task RemovingPlacementsRemovesTheirMarkers()
    {
        await using RemovalFixture fixture = await RemovalFixture.CreateAsync();
        await using AsyncServiceScope scope = fixture.Scope();
        EquipmentPlacementService placements = scope.ServiceProvider.GetRequiredService<EquipmentPlacementService>();

        OperationResult point = await placements.ReplacePointAsync(fixture.Equipment, fixture.Point, new([]),
            CancellationToken.None);
        OperationResult equipment = await placements.ReplaceEquipmentAsync(fixture.Equipment, new([]),
            CancellationToken.None);

        Assert.Equal(OperationStatus.Completed, point.Status);
        Assert.Equal(OperationStatus.Completed, equipment.Status);
        await using ScadaDbContext database = fixture.Open();
        Assert.False(await database.Set<GraphicPointMarker>().AnyAsync());
        Assert.Equal("hvac", (await database.Set<GraphicEquipmentMarker>().SingleAsync()).SubsystemId);
    }

    private static async Task<OperationResult> DeleteAsync(RemovalFixture fixture)
    {
        await using AsyncServiceScope scope = fixture.Scope();
        return await scope.ServiceProvider.GetRequiredService<EquipmentService>()
            .DeleteAsync(fixture.Equipment, CancellationToken.None);
    }

    private static async Task AssertUntouchedAsync(RemovalFixture fixture)
    {
        await using ScadaDbContext database = fixture.Open();
        Assert.True(await database.Set<EquipmentItem>().AnyAsync());
        Assert.Equal(3, await database.Set<AlarmRule>().CountAsync());
        Assert.Equal(3, await database.Set<AlarmSource>().CountAsync());
        Assert.Equal(1, await database.Set<AlarmGroupMember>().CountAsync());
        Assert.Null((await database.Set<AlarmEvent>().SingleAsync()).RecoveredAt);
        Assert.Equal(2, await database.Set<GraphicEquipmentMarker>().CountAsync());
        Assert.Equal(1, await database.Set<GraphicPointMarker>().CountAsync());
        Assert.Equal(0, fixture.Updates.AlarmChanges);
        Assert.Empty(fixture.Updates.Pushed);
    }
}

using Scada.Server.Database;
using Scada.Server.Modules.Energy.DemandShedding;
using Scada.Server.Modules.Equipment;
using Scada.Server.Modules.EquipmentControl;
using Scada.Server.Modules.Points;
using Scada.Server.Tests.Database;

namespace Scada.Server.Tests.Energy;

/// <summary>需要 PostgreSQL：設定 SCADA_SITE_TEST_CONNECTION 時執行。需量卸載挑選啟停點與判斷之後是否有人改動。</summary>
public sealed class DemandLoadSwitchPostgresTests
{
    private static readonly DateTimeOffset Stopped = new(2026, 12, 7, 8, 0, 0, TimeSpan.Zero);

    [SkippableFact]
    public async Task SwitchPointIsChosenOnlyWhenItIsUnambiguous()
    {
        await using TemporaryDatabase temporary = await TemporaryDatabase.CreateAsync();
        await using ScadaDbContext database = temporary.Open();
        Device device = new(Guid.NewGuid(), "lighting", "Fixture", "simulation");
        EquipmentItem single = Owner("單一"), dual = Owner("雙點"), unclear = Owner("不明");
        Guid[] points = [.. Enumerable.Range(0, 6).Select(_ => Guid.NewGuid())];
        Guid address = Guid.NewGuid();
        database.AddRange(device, single, dual, unclear, new Point(address, device.Id, "40001", true, false));
        database.AddRange(points.Select((id, index) => new Point(id, device.Id, $"啟停{index}", true, true)));
        await database.SaveChangesAsync();
        dual.RunPointId = points[2];
        database.AddRange(
            Switch(points[0], single, 0), Switch(points[1], dual, 0), Switch(points[2], dual, 1),
            Switch(points[3], unclear, 0), Switch(points[4], unclear, 1), Switch(points[5], single, 1, pulse: true));
        database.AddRange(points.Select(id => new PointDecodingConfiguration
        {
            PointId = id,
            Definition = """{"mode":"direct"}""",
            Sources = [new PointDecodingSource(PointDecodingSource.Value, 0, address)]
        }));
        database.Add(new PointSample(points[0], Stopped.UtcDateTime, 1, "good"));
        await database.SaveChangesAsync();
        EquipmentLoadSwitches switches = new(database);

        IReadOnlyList<LoadSwitch> found = await switches.ReadAsync(
            [new(single.Id, null), new(dual.Id, null), new(unclear.Id, null), new(Guid.NewGuid(), null)], default);

        Assert.Equal([single.Id, dual.Id, unclear.Id], found.Select(item => item.EquipmentId));
        Assert.Equal([points[0], points[2], null], found.Select(item => item.PointId));
        Assert.Equal([true, null, null], found.Select(item => item.IsOn));
        Assert.Equal(["啟停0"], found[0].Points.Select(item => item.Name));
        Assert.Equal(2, found[2].Points.Length);
        LoadSwitch specified = Assert.Single(await switches.ReadAsync([new(unclear.Id, points[4])], default));
        Assert.Equal(points[4], specified.PointId);
    }

    [SkippableFact]
    public async Task HistoryReportsWhoChangedTheSwitchAfterShedding()
    {
        await using TemporaryDatabase temporary = await TemporaryDatabase.CreateAsync();
        await using ScadaDbContext database = temporary.Open();
        Guid changed = Guid.NewGuid(), untouched = Guid.NewGuid(), failed = Guid.NewGuid();
        database.AddRange(
            Audit(changed, EquipmentCommandSource.LoadShedding, 0, "written"),
            Audit(changed, EquipmentCommandSource.Manual, 1, "written"),
            Audit(changed, EquipmentCommandSource.Manual, 2, "rejected"),
            Audit(untouched, EquipmentCommandSource.LoadShedding, 0, "written"),
            Audit(failed, EquipmentCommandSource.LoadShedding, 0, "failed"));
        await database.SaveChangesAsync();
        EquipmentLoadSwitches switches = new(database);
        DateTime since = Stopped.UtcDateTime;

        Assert.Equal(new LoadStopHistory(true, "actor1"), await switches.SinceAsync(changed, since, default));
        Assert.Equal(new LoadStopHistory(true, null), await switches.SinceAsync(untouched, since, default));
        Assert.Equal(new LoadStopHistory(false, null), await switches.SinceAsync(failed, since, default));
    }

    private static EquipmentItem Owner(string name) =>
        new() { Id = Guid.NewGuid(), Name = name, SubsystemId = "energy" };

    private static EquipmentPoint Switch(Guid point, EquipmentItem owner, int order, bool pulse = false) =>
        new() { PointId = point, EquipmentId = owner.Id, Writable = true, Pulse = pulse, DisplayOrder = order };

    private static EquipmentControlAudit Audit(Guid point, EquipmentCommandSource source, int minutes, string outcome) =>
        new(Guid.NewGuid(), point, $"actor{minutes}", source.ToString(), 0, Stopped.AddMinutes(minutes)) { Outcome = outcome };
}

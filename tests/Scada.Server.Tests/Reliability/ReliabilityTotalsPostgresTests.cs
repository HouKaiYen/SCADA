using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Time.Testing;
using Scada.Server.Database;
using Scada.Server.Modules;
using Scada.Server.Modules.Equipment;
using Scada.Server.Modules.Points;
using Scada.Server.Modules.Reliability;
using Scada.Server.Modules.Reliability.Calculation;
using Scada.Server.Tests.Database;

namespace Scada.Server.Tests.Reliability;

/// <summary>需要 PostgreSQL：設定 SCADA_SITE_TEST_CONNECTION 時執行。多版設定的累計，結果清單與運轉時數一致。</summary>
public sealed class ReliabilityTotalsPostgresTests
{
    [SkippableFact]
    public async Task ResultsAndRuntimesAddUpEveryRevision()
    {
        await using TemporaryDatabase temporary = await TemporaryDatabase.CreateAsync();
        DateTime start = new(2026, 7, 1, 0, 0, 0, DateTimeKind.Utc);
        EquipmentItem pump = new() { Id = Guid.NewGuid(), Name = "泵浦 A", SubsystemId = "energy" };
        EquipmentItem removed = new() { Id = Guid.NewGuid(), Name = "泵浦 B", SubsystemId = "energy" };
        Device device = new(Guid.NewGuid(), "lighting", "Fixture", "simulation");
        Point run = new(Guid.NewGuid(), device.Id, "Run", true, false);
        Point fault = new(Guid.NewGuid(), device.Id, "Fault", true, false);
        Point otherFault = new(Guid.NewGuid(), device.Id, "Other fault", true, false);
        await using ScadaDbContext database = temporary.Open();
        database.AddRange(pump, removed, device, run, fault, otherFault);
        await database.SaveChangesAsync();
        database.AddRange(new EquipmentPoint { PointId = run.Id, EquipmentId = pump.Id },
            new EquipmentPoint { PointId = fault.Id, EquipmentId = pump.Id, DisplayOrder = 1 },
            new EquipmentPoint { PointId = otherFault.Id, EquipmentId = removed.Id });
        await database.SaveChangesAsync();
        database.AddRange(
            new ReliabilityBinding(pump.Id, start, run.Id, 1, fault.Id, 1, 60),
            new ReliabilityBinding(pump.Id, start.AddSeconds(30), run.Id, 1, fault.Id, 1, 60),
            new ReliabilityBinding(removed.Id, start, null, 1, otherFault.Id, 1, 60),
            new PointSample(run.Id, start, 1, "good"),
            new PointSample(fault.Id, start, 0, "good"),
            new PointSample(run.Id, start.AddSeconds(30), 1, "good"),
            new PointSample(fault.Id, start.AddSeconds(30), 0, "good"));
        await database.SaveChangesAsync();

        using MemoryCache cache = new(new MemoryCacheOptions());
        ReliabilityService service = new(database, new FakeTimeProvider(new DateTimeOffset(start.AddSeconds(50))),
            new ReliabilityTotals(cache), new ReliabilityReader(database));

        OperationResult result = await service.ResultsAsync(default);
        ReliabilityService.ResultResponse[] results =
            [.. Assert.IsAssignableFrom<IEnumerable<ReliabilityService.ResultResponse>>(result.Data)];
        ReliabilityService.ResultResponse counted = results.Single(item => item.EquipmentId == pump.Id);
        Assert.Equal((start, 50d, 0d, true), (counted.From, counted.OperatingSeconds, counted.OverloadSeconds,
            counted.HasAccumulatedTime));
        Assert.True(results.Single(item => item.EquipmentId == removed.Id).NeedsReselection);

        IReadOnlyList<EquipmentRuntime> runtimes = await service.RuntimesAsync(start, start.AddSeconds(50), null, default);
        Assert.Equal([(pump.Id, (double?)50), (removed.Id, null)],
            runtimes.Select(item => (item.Id, item.OperatingSeconds)));
    }
}

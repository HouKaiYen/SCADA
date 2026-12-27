using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Scada.Server.Database;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Communication;
using Scada.Server.Modules.Communication.Bacnet;
using Scada.Server.Modules.Communication.Modbus;
using Scada.Server.Modules.Equipment;
using Scada.Server.Modules.Equipment.Items;
using Scada.Server.Modules.EquipmentControl;
using Scada.Server.Modules.Points;
using Scada.Server.Modules.Site;
using Scada.Server.Tests.Database;
using Scada.Server.Tests.Licensing;

namespace Scada.Server.Tests.EquipmentControl;

/// <summary>需要 PostgreSQL：設定 SCADA_SITE_TEST_CONNECTION 時執行。同時受理的命令，一筆寫入出錯不影響其他筆。</summary>
public sealed class ControlBatchFailurePostgresTests
{
    [SkippableFact]
    public async Task OneFailingWriteDoesNotStopTheRest()
    {
        await using TemporaryDatabase temporary = await TemporaryDatabase.CreateAsync();
        Guid connection = Guid.NewGuid(), equipment = Guid.NewGuid();
        Device module = new(Guid.NewGuid(), "lighting", "Module", "modbus");
        Device simulated = new(Guid.NewGuid(), "lighting", "Simulated", "simulation");
        Point coil = new(Guid.NewGuid(), module.Id, "00001", true, false);
        Point pump = new(Guid.NewGuid(), module.Id, "Pump", true, true);
        Point lamp = new(Guid.NewGuid(), simulated.Id, "Lamp", true, false);
        await using (ScadaDbContext database = temporary.Open())
        {
            database.AddRange(module, simulated);
            database.Add(new ModbusConnection(connection, "rtu", null, null, "COM9", 9600, 8, "none", 1));
            database.Add(new EquipmentItem { Id = equipment, Name = "Pump", SubsystemId = "energy" });
            await database.SaveChangesAsync();
            database.Add(new ModbusDevice(module.Id, connection, "rtu", 1));
            database.AddRange(coil, pump, lamp);
            await database.SaveChangesAsync();
            database.Add(new ModbusPoint(coil.Id, "coil", 0));
            database.Add(new PointBinding(lamp.Id, "sim/Lamp"));
            database.Add(new EquipmentPoint { PointId = pump.Id, EquipmentId = equipment, Writable = true });
            database.Add(new PointDecodingConfiguration
            {
                PointId = pump.Id,
                Definition = """{"mode":"direct"}""",
                Sources = [new PointDecodingSource(PointDecodingSource.Value, 0, coil.Id)]
            });
            await database.SaveChangesAsync();
        }

        ServiceCollection services = new();
        temporary.AddTo(services);
        services.AddScoped<RoleAccess>();
        services.AddScoped<IEquipmentScope, EquipmentAccessScope>();
        services.AddScoped<ISiteViewingScope, SiteAccessScope>();
        await using ServiceProvider provider = services.BuildServiceProvider();
        IConfiguration configuration = new ConfigurationBuilder().AddInMemoryCollection(
            [new($"EquipmentControl:Points:{lamp.Id}:Writable", "true")]).Build();
        // 序列埠被其他程式占用時的錯誤
        using ModbusDriver modbus = new(_ => throw new UnauthorizedAccessException("Access to the port 'COM9' is denied."));
        using EquipmentControlService control = new(provider.GetRequiredService<IServiceScopeFactory>(), configuration,
            new SimulatedPointDriver(), modbus, new BacnetDriver(TimeProvider.System), TimeProvider.System,
            new TestRunPermit(), NullLogger<EquipmentControlService>.Instance);

        // 先排入再啟動，兩筆在同一批處理
        Task<EquipmentControlAudit> first = Send(pump), second = Send(lamp);
        await control.StartAsync(default);

        EquipmentControlAudit failed = await first;
        Assert.Equal(("failed", ControlReasons.WriteFailed), (failed.Outcome, failed.Reason));
        Assert.Null(failed.ExecutedAt);
        EquipmentControlAudit written = await second;
        Assert.Equal(("written", "confirmed"), (written.Outcome, written.Feedback));
        await control.StopAsync(default);

        await using ScadaDbContext saved = temporary.Open();
        Assert.False(saved.Set<EquipmentControlAudit>().Any(item => item.Outcome == "pending"));

        Task<EquipmentControlAudit> Send(Point point) => control.ExecuteAsync(
            new EquipmentControlRequest(point.Id, 1, "ghost", EquipmentCommandSource.Schedule, SourceName: "夜間排程"), default);
    }
}

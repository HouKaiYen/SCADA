using Microsoft.Extensions.Configuration;
using Scada.Server.Database;
using Scada.Server.Modules.Communication.Modbus;
using Scada.Server.Modules.Equipment;
using Scada.Server.Modules.Equipment.Items;
using Scada.Server.Modules.EquipmentControl.Interlocks;
using Scada.Server.Modules.EquipmentControl.Interlocks.Rules;
using Scada.Server.Modules.EquipmentControl.Schedules;
using Scada.Server.Modules.Points;
using Scada.Server.Tests.Database;

namespace Scada.Server.Tests.EquipmentControl;

/// <summary>需要 PostgreSQL：設定 SCADA_SITE_TEST_CONNECTION 時執行。無段色溫的範圍在儲存排程與發布連動時就檢查。</summary>
public sealed class ColorTempRangePostgresTests
{
    private static readonly IConfiguration Configuration = new ConfigurationBuilder().Build();

    [SkippableTheory]
    [InlineData(0, null)]
    [InlineData(100, null)]
    [InlineData(150, "08:00 的色溫 150 超出可用範圍 0–100")]
    [InlineData(-1, "08:00 的色溫 -1 超出可用範圍 0–100")]
    public async Task ScheduleValuesMustStayInTheRange(double value, string? problem)
    {
        await using TemporaryDatabase temporary = await TemporaryDatabase.CreateAsync();
        Guid lamp = await SeedAsync(temporary);
        await using ScadaDbContext database = temporary.Open();
        ScheduleService.Definition definition = new([new(lamp, Kind: ScheduleDefinitionRules.ControlKind)], [], "開燈",
            ScheduleDefinitionRules.WeeklyMode, [DayOfWeek.Monday],
            Entries: [new("08:00", [new(0, ScheduleDefinitionRules.SetOp, value)])]);

        EquipmentSchedule[] targets = await ScheduleDefinitions.ResolveAsync(database, Configuration, definition, default);

        Assert.Equal(problem is null, targets.Single().IsValid);
        Assert.Equal(problem, await ScheduleDefinitions.ColorTempProblemAsync(database, definition, default));
    }

    [SkippableTheory]
    [InlineData(100.0, 0.0, null)]
    [InlineData(150.0, null, "色溫 150 超出可用範圍 0–100")]
    [InlineData(null, 101.0, "色溫 101 超出可用範圍 0–100")]
    public async Task RuleActionsMustStayInTheRange(double? onTrue, double? onFalse, string? problem)
    {
        await using TemporaryDatabase temporary = await TemporaryDatabase.CreateAsync();
        Guid lamp = await SeedAsync(temporary);
        await using ScadaDbContext database = temporary.Open();
        RuleGraph graph = new([
            new("time", new TimeNode([1], "08:00", "18:00"), 0, 0),
            new("act", new ActionNode(lamp.ToString(), false, onTrue, onFalse), 0, 0)
        ], [new("time", "act")]);

        List<RuleProblem> problems = RuleValidator.Validate(graph,
            await new InterlockTargetReader(database, Configuration).ForAsync(graph, default));

        Assert.Equal(problem is null ? [] : [new RuleProblem("act", problem)], problems);
    }

    /// <summary>一盞無段色溫燈，寫入值範圍 0–100；回傳色溫點位。</summary>
    private static async Task<Guid> SeedAsync(TemporaryDatabase temporary)
    {
        Guid connection = Guid.NewGuid(), equipment = Guid.NewGuid();
        Device module = new(Guid.NewGuid(), "lighting", "Module", "modbus");
        Point register = new(Guid.NewGuid(), module.Id, "40001", true, false);
        Point temperature = new(Guid.NewGuid(), module.Id, "色溫", true, true);
        await using ScadaDbContext database = temporary.Open();
        database.Add(module);
        database.Add(new ModbusConnection(connection, "rtu", null, null, "COM9", 9600, 8, "none", 1));
        database.Add(new EquipmentItem { Id = equipment, Name = "Lamp", SubsystemId = "energy" });
        await database.SaveChangesAsync();
        database.Add(new ModbusDevice(module.Id, connection, "rtu", 1));
        database.AddRange(register, temperature);
        await database.SaveChangesAsync();
        database.Add(new ModbusPoint(register.Id, "holdingRegister", 0));
        database.Add(new EquipmentPoint { PointId = temperature.Id, EquipmentId = equipment, Writable = true });
        database.Add(new PointDecodingConfiguration
        {
            PointId = temperature.Id,
            Definition = """{"mode":"registers","format":"uint16"}""",
            Sources = [new PointDecodingSource(PointDecodingSource.Value, 0, register.Id)]
        });
        await database.SaveChangesAsync();
        database.Add(new EquipmentLighting
        {
            EquipmentId = equipment,
            ColorTempMode = "stepless",
            ColorTempPointId = temperature.Id,
            ColorTempMin = 0,
            ColorTempMax = 100,
            ColorTempKelvinMin = 2700,
            ColorTempKelvinMax = 6500
        });
        await database.SaveChangesAsync();
        return temperature.Id;
    }
}

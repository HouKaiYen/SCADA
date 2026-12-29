using Microsoft.EntityFrameworkCore;
using Npgsql;
using Scada.Server.Tests.Database;
using Scada.Server.Database;
using Scada.Server.Modules.Alarms;
using Scada.Server.Modules.Equipment;
using Scada.Server.Modules.Points;
using Scada.Server.Modules.Site;

namespace Scada.Server.Tests.Equipment;

/// <summary>
/// 設備與點位資料表的約束。需要 PostgreSQL：設定 SCADA_SITE_TEST_CONNECTION 時執行（專用測試資料庫）。
/// 本機未設定時略過；CI（環境變數 CI=true）未設定時失敗。
/// </summary>
public sealed class EquipmentSchemaPostgresTests
{
    private sealed record Fixture(ScadaDbContext Database, Guid EquipmentId, Guid Run, Guid Fault, Guid Temperature);

    private static async Task<Fixture> CreateAsync()
    {
        string? connection = Environment.GetEnvironmentVariable("SCADA_SITE_TEST_CONNECTION");
        Assert.False(connection is null && Environment.GetEnvironmentVariable("CI") == "true",
            "CI 未設定 SCADA_SITE_TEST_CONNECTION，PostgreSQL 情境不得略過。");
        Skip.If(connection is null, "未設定 SCADA_SITE_TEST_CONNECTION，略過 PostgreSQL 情境。");
        ScadaDbContext database = new(new DbContextOptionsBuilder<ScadaDbContext>().UseNpgsql(connection).Options);
        await SharedDatabase.MigrateAsync(database);

        Guid page = Guid.NewGuid();
        string subsystem = $"t{Guid.NewGuid():N}"[..12];
        Guid device = Guid.NewGuid();
        Guid equipment = Guid.NewGuid();
        Guid run = Guid.NewGuid(), fault = Guid.NewGuid(), temperature = Guid.NewGuid();
        database.Add(new SitePage(page, $"P{page:N}"[..12], 0));
        database.Add(new SiteSubsystem(subsystem, true));
        database.Add(new SiteSubsystemPage(subsystem, page));
        database.Add(new Device(device, "ventilation", "Fixture module", "simulation"));
        database.AddRange(new Point(run, device, "運轉", true, true), new Point(fault, device, "故障", true, true),
            new Point(temperature, device, "溫度", true, true));
        database.Add(new EquipmentItem { Id = equipment, Name = "AHU-1", SubsystemId = subsystem, PageId = page });
        await database.SaveChangesAsync();
        database.AddRange(
            new EquipmentPoint { PointId = run, EquipmentId = equipment, DisplayOrder = 0, OffText = "停止", OnText = "運轉" },
            new EquipmentPoint { PointId = fault, EquipmentId = equipment, DisplayOrder = 1, OffText = "正常", OnText = "故障" },
            new EquipmentPoint { PointId = temperature, EquipmentId = equipment, DisplayOrder = 2, Unit = "°C" });
        await database.SaveChangesAsync();
        return new Fixture(database, equipment, run, fault, temperature);
    }

    private static async Task<string> RejectedAsync(ScadaDbContext database, FormattableString sql)
    {
        PostgresException error = await Assert.ThrowsAsync<PostgresException>(() => database.Database.ExecuteSqlAsync(sql));
        return error.SqlState;
    }

    [SkippableFact]
    public async Task FeedbackAndRunPointMustBelongToSameEquipment()
    {
        Fixture fixture = await CreateAsync();
        await using ScadaDbContext database = fixture.Database;
        Fixture other = await CreateAsync();
        await using ScadaDbContext _ = other.Database;

        Assert.Equal(PostgresErrorCodes.ForeignKeyViolation, await RejectedAsync(database,
            $"UPDATE scada_equipment_points SET writable = true, feedback_point_id = {other.Run} WHERE point_id = {fixture.Run}"));
        Assert.Equal(PostgresErrorCodes.ForeignKeyViolation, await RejectedAsync(database,
            $"UPDATE scada_equipment SET run_point_id = {other.Run} WHERE id = {fixture.EquipmentId}"));
        Assert.Equal(PostgresErrorCodes.CheckViolation, await RejectedAsync(database,
            $"UPDATE scada_equipment_points SET writable = false, feedback_point_id = {fixture.Fault} WHERE point_id = {fixture.Run}"));
    }

    [SkippableFact]
    public async Task DeletingPointClearsRunPointFeedbackAndCardLayout()
    {
        Fixture fixture = await CreateAsync();
        await using ScadaDbContext database = fixture.Database;
        await database.Database.ExecuteSqlAsync($"""
            UPDATE scada_equipment SET run_point_id = {fixture.Run} WHERE id = {fixture.EquipmentId};
            UPDATE scada_equipment_points SET writable = true, feedback_point_id = {fixture.Run} WHERE point_id = {fixture.Fault};
            INSERT INTO scada_equipment_card_cells (equipment_id, row_index, column_index, point_id)
            VALUES ({fixture.EquipmentId}, 0, 0, {fixture.Run});
            """);

        await database.Database.ExecuteSqlAsync($"DELETE FROM scada_equipment_points WHERE point_id = {fixture.Run}");

        database.ChangeTracker.Clear();
        EquipmentItem equipment = await database.Set<EquipmentItem>().AsNoTracking().SingleAsync(item => item.Id == fixture.EquipmentId);
        Assert.Null(equipment.RunPointId);
        EquipmentPoint fault = await database.Set<EquipmentPoint>().AsNoTracking().SingleAsync(item => item.PointId == fixture.Fault);
        Assert.Null(fault.FeedbackPointId);
        Assert.False(await database.Set<EquipmentCardCell>().AnyAsync(cell => cell.EquipmentId == fixture.EquipmentId));
    }

    [SkippableFact]
    public async Task StatesAndAlarmsAreValidated()
    {
        Fixture fixture = await CreateAsync();
        await using ScadaDbContext database = fixture.Database;
        await database.Database.ExecuteSqlAsync(
            $"INSERT INTO scada_point_states (point_id, code, text, is_on) VALUES ({fixture.Fault}, 0, '正常', false), ({fixture.Fault}, 1, '故障', true)");

        Assert.Equal(PostgresErrorCodes.UniqueViolation, await RejectedAsync(database,
            $"UPDATE scada_point_states SET is_on = true WHERE point_id = {fixture.Fault} AND code = 0"));
        Assert.Equal(PostgresErrorCodes.CheckViolation, await RejectedAsync(database,
            $"INSERT INTO scada_point_states (point_id, code, text, level) VALUES ({fixture.Fault}, 2, '跳脫', 2)"));
        Assert.Equal(PostgresErrorCodes.CheckViolation, await RejectedAsync(database,
            $"INSERT INTO scada_point_alarms (point_id, enabled, condition, text, level) VALUES ({fixture.Temperature}, true, 'above', '溫度過高', 3)"));
        await database.Database.ExecuteSqlAsync(
            $"INSERT INTO scada_point_alarms (point_id, enabled, condition, threshold, text, level, arming_switch) VALUES ({fixture.Temperature}, true, 'above', 28.5, '溫度過高', 3, true)");
        await database.Database.ExecuteSqlAsync(
            $"INSERT INTO scada_point_arming (point_id, armed, source, updated_at) VALUES ({fixture.Temperature}, false, 'manual', now())");

        await database.Database.ExecuteSqlAsync($"DELETE FROM scada_equipment WHERE id = {fixture.EquipmentId}");
        Assert.False(await database.Set<PointAlarm>().AnyAsync(alarm => alarm.PointId == fixture.Temperature));
        Assert.False(await database.Set<PointArming>().AnyAsync(arming => arming.PointId == fixture.Temperature));
        Assert.False(await database.Set<PointState>().AnyAsync(state => state.PointId == fixture.Fault));
    }

    [SkippableFact]
    public async Task GeneratedAlarmRuleIsUniquePerPointAndCode()
    {
        Fixture fixture = await CreateAsync();
        await using ScadaDbContext database = fixture.Database;
        database.Add(new AlarmRule(Guid.NewGuid(), "故障", "hvac", 3, null, fixture.Fault, null));
        database.Add(new AlarmRule(Guid.NewGuid(), "手動規則一", "hvac", 3, null));
        database.Add(new AlarmRule(Guid.NewGuid(), "手動規則二", "hvac", 3, null));
        await database.SaveChangesAsync();

        Assert.Equal(PostgresErrorCodes.UniqueViolation, await RejectedAsync(database,
            $"INSERT INTO scada_alarm_rules (id, name, category, priority, origin_point_id) VALUES ({Guid.NewGuid()}, '重複', 'hvac', 3, {fixture.Fault})"));
        Assert.Equal(PostgresErrorCodes.CheckViolation, await RejectedAsync(database,
            $"INSERT INTO scada_alarm_rules (id, name, category, priority, origin_code) VALUES ({Guid.NewGuid()}, '無點位代碼', 'hvac', 3, 1)"));
        Guid rule = Guid.NewGuid();
        await database.Database.ExecuteSqlAsync(
            $"INSERT INTO scada_alarm_rules (id, name, category, priority) VALUES ({rule}, '高溫', 'hvac', 3)");
        Assert.Equal(PostgresErrorCodes.CheckViolation, await RejectedAsync(database,
            $"INSERT INTO scada_alarm_sources (rule_id, point_id, active_value, condition) VALUES ({rule}, {fixture.Temperature}, 0, 'below')"));
    }
}

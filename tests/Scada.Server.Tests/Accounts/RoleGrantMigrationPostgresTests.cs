using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql;
using Scada.Server.Database;

namespace Scada.Server.Tests.Accounts;

/// <summary>
/// 角色授權由逐頁、逐設備改為子系統授權的升級遷移。需要 PostgreSQL 且連線帳號可建立資料庫：
/// 設定 SCADA_SITE_TEST_CONNECTION 時執行（會建立並移除專用的暫時資料庫）。
/// 本機未設定時略過；CI（環境變數 CI=true）未設定時失敗。
/// </summary>
public sealed class RoleGrantMigrationPostgresTests
{
    private const string BeforeMigration = "20261218032357_EngineerOwnsAdministration";

    [SkippableFact]
    public async Task UpgradeKeepsVisiblePagesAndControllableDevicesAndSeedsBuiltInDefaults()
    {
        string? connection = Environment.GetEnvironmentVariable("SCADA_SITE_TEST_CONNECTION");
        Assert.False(connection is null && Environment.GetEnvironmentVariable("CI") == "true",
            "CI 未設定 SCADA_SITE_TEST_CONNECTION，PostgreSQL 情境不得略過。");
        Skip.If(connection is null, "未設定 SCADA_SITE_TEST_CONNECTION，略過 PostgreSQL 情境。");

        string name = $"scada_migration_{Guid.NewGuid():N}";
        NpgsqlConnectionStringBuilder admin = new(connection);
        NpgsqlConnectionStringBuilder temporary = new(connection) { Database = name, Pooling = false };
        await using (NpgsqlConnection create = new(admin.ConnectionString))
        {
            await create.OpenAsync();
            await using NpgsqlCommand command = new($"CREATE DATABASE {name}", create);
            await command.ExecuteNonQueryAsync();
        }

        try
        {
            await using ScadaDbContext database = new(new DbContextOptionsBuilder<ScadaDbContext>()
                .UseNpgsql(temporary.ConnectionString).Options);
            await database.Database.GetService<IMigrator>().MigrateAsync(BeforeMigration);

            Guid device = Guid.NewGuid(), point = Guid.NewGuid(), equipment = Guid.NewGuid(), page = Guid.NewGuid();
            string slug = $"ventilation-{page}";
            string deviceText = device.ToString();
            await database.Database.ExecuteSqlAsync($"""
                INSERT INTO scada_roles (id, name, is_built_in) VALUES ('night-shift', '夜班', false);
                INSERT INTO scada_devices (id, category_code, name, protocol) VALUES ({device}, 'ventilation', 'Old device', 'simulation');
                INSERT INTO scada_points (id, device_id, name, enabled) VALUES ({point}, {device}, 'Run', true);
                INSERT INTO scada_equipment (id, name, subsystem_id, revision) VALUES ({equipment}, 'AHU-1', 'ventilation', 0);
                INSERT INTO scada_equipment_points (point_id, equipment_id, display_order, off_text, on_text, unit)
                    VALUES ({point}, {equipment}, 0, '', '', '');
                INSERT INTO scada_role_grants (role_id, resource_type, resource_id, action) VALUES
                    ('night-shift', 'graphic-page', {slug}, 'view'),
                    ('night-shift', 'graphic-page', 'demo-fan', 'view'),
                    ('night-shift', 'manual-control', {deviceText}, 'start'),
                    ('night-shift', 'manual-control', {deviceText}, 'set-speed'),
                    ('night-shift', 'schedule', {deviceText}, 'edit-start'),
                    ('operator', 'manual-control', {deviceText}, 'stop');
                """);

            await database.Database.MigrateAsync();

            Assert.Equal(["view"], await ColumnAsync(database, "SELECT action FROM scada_role_subsystem_grants WHERE role_id = 'night-shift' AND subsystem_id = 'ventilation'"));
            Assert.Equal(["controlSetpoint", "controlStart", "scheduleTime"], await ColumnAsync(database,
                $"SELECT action FROM scada_role_equipment_exception_actions WHERE role_id = 'night-shift' AND equipment_id = '{equipment}' ORDER BY action"));
            Assert.Equal(["view"], await ColumnAsync(database, "SELECT action FROM scada_role_subsystem_grants WHERE role_id = 'night-shift'"));
            Assert.Equal(13, (await ColumnAsync(database, "SELECT subsystem_id FROM scada_role_subsystem_grants WHERE role_id = 'viewer' AND action = 'view'")).Count);
            Assert.Equal(["controlSetpoint", "controlStart", "controlStop", "view"], await ColumnAsync(database,
                "SELECT action FROM scada_role_subsystem_grants WHERE role_id = 'operator' AND subsystem_id = 'hvac' ORDER BY action"));
            Assert.Equal(["automationSwitch", "loadSheddingSwitch"], await ColumnAsync(database, "SELECT switch FROM scada_role_switches WHERE role_id = 'administrator' ORDER BY switch"));
            Assert.Empty(await ColumnAsync(database, "SELECT switch FROM scada_role_switches WHERE role_id = 'operator'"));
            Assert.Equal([null], await ColumnAsync(database, "SELECT to_regclass('scada_role_grants')::text"));
        }
        finally
        {
            NpgsqlConnection.ClearAllPools();
            await using NpgsqlConnection drop = new(admin.ConnectionString);
            await drop.OpenAsync();
            await using NpgsqlCommand command = new($"DROP DATABASE IF EXISTS {name} WITH (FORCE)", drop);
            await command.ExecuteNonQueryAsync();
        }
    }

    private static async Task<List<string?>> ColumnAsync(ScadaDbContext database, string sql)
    {
        await using NpgsqlCommand command = new(sql, (NpgsqlConnection)database.Database.GetDbConnection());
        if (command.Connection!.State != System.Data.ConnectionState.Open)
        {
            await command.Connection.OpenAsync();
        }
        List<string?> values = [];
        await using NpgsqlDataReader reader = await command.ExecuteReaderAsync();
        while (await reader.ReadAsync())
        {
            values.Add(reader.IsDBNull(0) ? null : reader.GetString(0));
        }
        return values;
    }
}

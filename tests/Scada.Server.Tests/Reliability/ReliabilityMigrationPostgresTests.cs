using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql;
using Scada.Server.Database;

namespace Scada.Server.Tests.Reliability;

/// <summary>
/// 可靠度設定改以設備為主鍵的升級遷移。需要 PostgreSQL 且連線帳號可建立資料庫：
/// 設定 SCADA_SITE_TEST_CONNECTION 時執行（會建立並移除專用的暫時資料庫）。
/// 本機未設定時略過；CI（環境變數 CI=true）未設定時失敗。
/// </summary>
public sealed class ReliabilityMigrationPostgresTests
{
    private const string BeforeMigration = "20261224133906_ScheduleRunRelations";

    [SkippableFact]
    public async Task UpgradeMovesBindingsToEquipmentAndPointRemovalKeepsThem()
    {
        string? connection = Environment.GetEnvironmentVariable("SCADA_SITE_TEST_CONNECTION");
        Assert.False(connection is null && Environment.GetEnvironmentVariable("CI") == "true",
            "CI 未設定 SCADA_SITE_TEST_CONNECTION，PostgreSQL 情境不得略過。");
        Skip.If(connection is null, "未設定 SCADA_SITE_TEST_CONNECTION，略過 PostgreSQL 情境。");

        string name = $"scada_migration_{Guid.NewGuid():N}";
        NpgsqlConnectionStringBuilder temporary = new(connection) { Database = name, Pooling = false };
        await ExecuteAsync(connection, $"CREATE DATABASE {name}");
        try
        {
            await using ScadaDbContext database = new(new DbContextOptionsBuilder<ScadaDbContext>()
                .UseNpgsql(temporary.ConnectionString).Options);
            await database.Database.GetService<IMigrator>().MigrateAsync(BeforeMigration);
            // 設備 e1 有點位 c1、c2；e2 有 c3、c4；c5 沒有所屬設備
            await ExecuteAsync(temporary.ConnectionString, """
                INSERT INTO scada_devices (id, category_code, name, protocol)
                VALUES ('00000000-0000-0000-0000-0000000000d1', 'hvac', 'PLC', 'simulator');
                INSERT INTO scada_points (id, device_id, name, enabled)
                SELECT ('00000000-0000-0000-0000-0000000000c' || key)::uuid, '00000000-0000-0000-0000-0000000000d1', key, false
                FROM generate_series(1, 5) AS series (number), LATERAL (SELECT number::text AS key) AS point;
                INSERT INTO scada_equipment (id, name, subsystem_id, revision)
                VALUES ('00000000-0000-0000-0000-0000000000e1', 'EF-01', 'hvac', 1),
                    ('00000000-0000-0000-0000-0000000000e2', 'EF-02', 'hvac', 1);
                INSERT INTO scada_equipment_points (equipment_id, point_id, display_order, off_text, on_text, unit)
                SELECT ('00000000-0000-0000-0000-0000000000e' || equipment)::uuid,
                    ('00000000-0000-0000-0000-0000000000c' || point)::uuid, position, '', '', ''
                FROM (VALUES ('1', '1', 0), ('1', '2', 1), ('2', '3', 0), ('2', '4', 1)) AS legacy (equipment, point, position);

                INSERT INTO scada_reliability_bindings
                    (device_id, effective_at, operating_point_id, operating_value, fault_point_id, fault_value, valid_for_seconds)
                SELECT '00000000-0000-0000-0000-0000000000d1', at::timestamptz,
                    ('00000000-0000-0000-0000-0000000000c' || operating)::uuid, 1,
                    ('00000000-0000-0000-0000-0000000000c' || fault)::uuid, fault_value, 60
                FROM (VALUES
                    ('2024-01-01Z', '1', '2', 1), ('2024-02-01Z', '1', '1', 0), ('2024-03-01Z', '3', '3', 1),
                    ('2024-04-01Z', '5', '5', 0)) AS legacy (at, operating, fault, fault_value);
                """);

            await database.Database.MigrateAsync();

            // 設備:月份:運轉點位:故障點位
            const string Bindings = """
                SELECT concat_ws(':', right(equipment_id::text, 2), extract(month FROM effective_at),
                    coalesce(right(operating_point_id::text, 2), '-'), coalesce(right(fault_point_id::text, 2), '-')) AS "Value"
                FROM scada_reliability_bindings ORDER BY effective_at
                """;
            Assert.Equal((IEnumerable<string>)["e1:1:c1:c2", "e1:2:c1:c1", "e2:3:-:-"],
                await database.Database.SqlQueryRaw<string>(Bindings).ToListAsync());

            await ExecuteAsync(temporary.ConnectionString,
                "DELETE FROM scada_points WHERE id = '00000000-0000-0000-0000-0000000000c2'");
            Assert.Equal((IEnumerable<string>)["e1:1:c1:-", "e1:2:c1:c1", "e2:3:-:-"],
                await database.Database.SqlQueryRaw<string>(Bindings).ToListAsync());

            await ExecuteAsync(temporary.ConnectionString,
                "DELETE FROM scada_equipment WHERE id = '00000000-0000-0000-0000-0000000000e1'");
            Assert.Equal((IEnumerable<string>)["e2:3:-:-"],
                await database.Database.SqlQueryRaw<string>(Bindings).ToListAsync());
        }
        finally
        {
            NpgsqlConnection.ClearAllPools();
            await ExecuteAsync(connection, $"DROP DATABASE IF EXISTS {name} WITH (FORCE)");
        }
    }

    private static async Task ExecuteAsync(string connection, string sql)
    {
        await using NpgsqlConnection open = new(connection);
        await open.OpenAsync();
        await using NpgsqlCommand command = new(sql, open);
        await command.ExecuteNonQueryAsync();
    }
}

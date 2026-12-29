using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql;
using Scada.Server.Database;

namespace Scada.Server.Tests.Graphics;

/// <summary>
/// 圖控版面改以子系統與頁面關聯的升級遷移。需要 PostgreSQL 且連線帳號可建立資料庫：
/// 設定 SCADA_SITE_TEST_CONNECTION 時執行（會建立並移除專用的暫時資料庫）。
/// 本機未設定時略過；CI（環境變數 CI=true）未設定時失敗。
/// </summary>
public sealed class GraphicPageMigrationPostgresTests
{
    private const string BeforeMigration = "20261224145207_ReliabilityByEquipment";

    [SkippableFact]
    public async Task UpgradeMovesMarkersToTablesAndRemovesOnlyUnusedLayouts()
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
            await ExecuteAsync(temporary.ConnectionString, """
                INSERT INTO site_pages (id, name, sort_order) VALUES
                    ('00000000-0000-0000-0000-0000000000f1', '1F', 0), ('00000000-0000-0000-0000-0000000000f2', '2F', 1);
                INSERT INTO site_subsystems (id, enabled, sort_order) VALUES ('hvac', true, 0)
                    ON CONFLICT (id) DO NOTHING;
                INSERT INTO site_subsystem_pages (subsystem_id, page_id)
                    VALUES ('hvac', '00000000-0000-0000-0000-0000000000f1');
                INSERT INTO scada_devices (id, category_code, name, protocol)
                VALUES ('00000000-0000-0000-0000-0000000000d1', 'hvac', 'PLC', 'simulator');
                INSERT INTO scada_points (id, device_id, name, enabled)
                VALUES ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000d1', '故障', false);
                INSERT INTO scada_equipment (id, name, subsystem_id, page_id, revision)
                VALUES ('00000000-0000-0000-0000-0000000000e1', 'AHU-01', 'hvac',
                    '00000000-0000-0000-0000-0000000000f1', 1);
                INSERT INTO scada_equipment_points (equipment_id, point_id, display_order, off_text, on_text, unit)
                VALUES ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000c1', 0, '', '', '');

                INSERT INTO scada_graphic_pages (slug, title, version, layout, media_type, background) VALUES
                    ('demo-fan', '舊圖控', 1, '[{"pointId":"00000000-0000-0000-0000-0000000000c1","x":0.5,"y":0.5}]',
                        'image/png', '\x89504e47'),
                    ('hvac-00000000-0000-0000-0000-0000000000f1', '1F', 3, '{
                        "positions":[
                            {"equipmentId":"00000000-0000-0000-0000-0000000000E1","x":10,"y":20},
                            {"equipmentId":"00000000-0000-0000-0000-0000000000e9","x":1,"y":1},
                            {"equipmentId":"point:00000000-0000-0000-0000-0000000000c1","x":30,"y":40},
                            {"equipmentId":"not-an-id","x":1,"y":1}],
                        "lights":[{"id":"light-1"}]}', NULL, NULL),
                    ('hvac-00000000-0000-0000-0000-0000000000f2', '2F', 1, '{"positions":[],"lights":[]}', NULL, NULL);
                """);

            await database.Database.MigrateAsync();

            const string Pages = """
                SELECT concat_ws(':', subsystem_id, right(page_id::text, 2), version, layout::text) AS "Value"
                FROM scada_graphic_pages
                """;
            Assert.Equal((IEnumerable<string>)["""hvac:f1:3:{"lights": [{"id": "light-1"}]}"""],
                await database.Database.SqlQueryRaw<string>(Pages.Replace("{", "{{").Replace("}", "}}")).ToListAsync());
            // 種類:識別碼末兩碼:x:y
            const string Markers = """
                SELECT concat_ws(':', 'equipment', right(equipment_id::text, 2), x, y) AS "Value"
                FROM scada_graphic_equipment_markers
                UNION ALL
                SELECT concat_ws(':', 'point', right(point_id::text, 2), x, y) FROM scada_graphic_point_markers
                """;
            Assert.Equal((IEnumerable<string>)["equipment:e1:10:20", "point:c1:30:40"],
                await database.Database.SqlQueryRaw<string>(Markers).ToListAsync());

            // 版面隨子系統取消使用頁面刪除，設備與點位不受影響
            await ExecuteAsync(temporary.ConnectionString, """
                DELETE FROM scada_equipment_points; DELETE FROM scada_equipment;
                """);
            Assert.Empty(await database.Database.SqlQueryRaw<string>(Markers).ToListAsync());
            await ExecuteAsync(temporary.ConnectionString, "DELETE FROM scada_site_subsystem_pages");
            Assert.Empty(await database.Database.SqlQueryRaw<string>(
                """SELECT subsystem_id AS "Value" FROM scada_graphic_pages""").ToListAsync());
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

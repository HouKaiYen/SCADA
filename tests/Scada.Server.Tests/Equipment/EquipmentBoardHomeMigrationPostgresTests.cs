using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql;
using Scada.Server.Database;

namespace Scada.Server.Tests.Equipment;

/// <summary>移除受信總機欄位：沒有所在頁面的受信總機改到消防第一張點位總表，資料保留且可還原。</summary>
public sealed class EquipmentBoardHomeMigrationPostgresTests
{
    private const string BeforeMigration = "20261225072545_ConfigVersionPlans";

    private const string Equipment = """
        SELECT name || ':' || coalesce((SELECT name FROM scada_site_pages WHERE id = page_id), '-') AS "Value"
        FROM scada_equipment ORDER BY name
        """;

    [SkippableTheory]
    [InlineData(true, "panel:總表一")]
    [InlineData(false, "panel:-")]
    public async Task PagelessFirePanelsMoveToTheFirstBoardAndCanBeRestored(bool hasBoards, string expected)
    {
        string? connection = Environment.GetEnvironmentVariable("SCADA_SITE_TEST_CONNECTION");
        Assert.False(connection is null && Environment.GetEnvironmentVariable("CI") == "true",
            "CI 必須設定 SCADA_SITE_TEST_CONNECTION。");
        Skip.If(connection is null, "未設定 SCADA_SITE_TEST_CONNECTION，略過 PostgreSQL 情境。");
        string name = $"scada_boardhome_{Guid.NewGuid():N}";
        NpgsqlConnectionStringBuilder temporary = new(connection) { Database = name, Pooling = false };
        await ExecuteAsync(connection, $"CREATE DATABASE {name}");
        try
        {
            await using ScadaDbContext database = new(new DbContextOptionsBuilder<ScadaDbContext>()
                .UseNpgsql(temporary.ConnectionString).Options);
            IMigrator migrator = database.Database.GetService<IMigrator>();
            await migrator.MigrateAsync(BeforeMigration);
            // 清單順序與建立順序相反，確認取排序第一張
            await ExecuteAsync(temporary.ConnectionString, $"""
                INSERT INTO site_pages (id, name, sort_order, kind) VALUES
                    ('00000000-0000-0000-0000-000000000001', '3F', 0, 'plan')
                    {(hasBoards ? """
                        , ('00000000-0000-0000-0000-000000000002', '總表二', 2, 'board')
                        , ('00000000-0000-0000-0000-000000000003', '總表一', 1, 'board')
                        """ : "")};
                INSERT INTO site_subsystems (id, enabled, sort_order) VALUES ('fire', true, 0)
                    ON CONFLICT (id) DO NOTHING;
                INSERT INTO site_subsystem_pages (subsystem_id, page_id) SELECT 'fire', id FROM site_pages;
                INSERT INTO scada_equipment (id, name, subsystem_id, page_id, fire_panel, revision) VALUES
                    (gen_random_uuid(), 'panel', 'fire', NULL, true, 0),
                    (gen_random_uuid(), 'pump', 'fire', '00000000-0000-0000-0000-000000000001', false, 0);
                """);

            await migrator.MigrateAsync();
            Assert.Equal([expected, "pump:3F"],
                await database.Database.SqlQueryRaw<string>(Equipment).ToListAsync());

            await migrator.MigrateAsync(BeforeMigration);
            Assert.Equal(["panel:-:true", "pump:3F:false"], await database.Database.SqlQueryRaw<string>("""
                SELECT name || ':' || coalesce((SELECT name FROM site_pages WHERE id = page_id), '-')
                    || ':' || fire_panel::text AS "Value"
                FROM scada_equipment ORDER BY name
                """).ToListAsync());
        }
        finally
        {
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

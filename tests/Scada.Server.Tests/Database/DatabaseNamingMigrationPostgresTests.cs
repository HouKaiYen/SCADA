using System.Text;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Npgsql;
using Scada.Server.Database;
using Scada.Server.Modules.Cameras;
using Scada.Server.Modules.ConfigVersions.ProjectFiles;
using Scada.Server.Modules.ConfigVersions.Snapshots;

namespace Scada.Server.Tests.Database;

/// <summary>
/// 資料表、欄位、主鍵、索引與外鍵改名的遷移：只改名不重建，既有資料與存檔照常可用，並可還原。
/// 遷移前的 SQL 使用舊名稱。
/// </summary>
public sealed class DatabaseNamingMigrationPostgresTests
{
    internal const string BeforeMigration = "20261227092127_ConnectionRetryAndRequestPause";
    private const string NamingMigration = "20261228013334_UnifyDatabaseNames";
    private const string VersionId = "90000000-0000-0000-0000-000000000001";

    private static readonly (string Original, string Renamed)[] RenamedTables =
    [
        ("alarm_reactions", "scada_alarm_reactions"), ("alarm_reaction_revision", "scada_alarm_reaction_revision"),
        ("site_configuration", "scada_site_configuration"), ("site_internal_networks", "scada_site_internal_networks"),
        ("site_pages", "scada_site_pages"), ("site_subsystems", "scada_site_subsystems"),
        ("site_subsystem_pages", "scada_site_subsystem_pages")
    ];

    private const string Seed = """
        INSERT INTO site_plans (id, name, media_type, width, height, content, created_at)
        VALUES ('10000000-0000-0000-0000-000000000001', '一樓', 'image/png', 1, 1, '\x89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da6364f8cf500f00038601805a347d6b0000000049454e44ae426082', '2026-12-01Z');
        INSERT INTO site_pages (id, name, sort_order, plan_id, kind)
        VALUES ('20000000-0000-0000-0000-000000000001', '一樓平面', 0, '10000000-0000-0000-0000-000000000001', 'plan');
        INSERT INTO site_subsystems (id, enabled, sort_order, public_view) VALUES ('hvac', true, 0, false);
        INSERT INTO site_subsystem_pages (subsystem_id, page_id) VALUES ('hvac', '20000000-0000-0000-0000-000000000001');
        INSERT INTO site_internal_networks (network, excluded, description) VALUES ('10.0.0.0/8', false, '內網');
        INSERT INTO scada_devices (id, category_code, name)
        SELECT '30000000-0000-0000-0000-000000000001', code, '冰機' FROM scada_device_categories ORDER BY code LIMIT 1;
        INSERT INTO scada_points (id, device_id, name)
        VALUES ('40000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', '跳脫');
        INSERT INTO scada_alarm_rules (id, name, category, priority, origin_point_id)
        VALUES ('50000000-0000-0000-0000-000000000001', '群組', '一般', 1, '40000000-0000-0000-0000-000000000001');
        INSERT INTO scada_alarm_groups (rule_id, category, position) VALUES ('50000000-0000-0000-0000-000000000001', '一般', 0);
        INSERT INTO scada_alarm_group_members (rule_id, point_id)
        VALUES ('50000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001');
        INSERT INTO scada_managed_schedules ("Id", "Revision", "Draft", "Published", "Enabled", "EffectiveAt")
        VALUES ('60000000-0000-0000-0000-000000000001', 3, '{"Name":"草稿","PointId":1}', '{"Name":"發布"}', true, '2026-12-01Z');
        INSERT INTO scada_equipment_schedule_runs ("ScheduleId", "PointId", "Kind", "ScheduledAt", "Outcome")
        VALUES ('60000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001', 'control', '2026-12-01Z', 'submitted');
        INSERT INTO scada_equipment_interlock_rules ("Id", "Revision", "RunVersion", "Enabled", "Name", "DefinitionJson",
            "DraftJson", "PausedReason", "LastTriggeredAt", "RuntimeStateJson")
        VALUES ('70000000-0000-0000-0000-000000000001', 2, 4, true, '連動', '{"Conditions":[]}', '{"Name":"草稿"}', '震盪',
            '2026-12-01Z', '{"Id":1}');
        INSERT INTO scada_automation_settings ("Id", "Paused", "UpdatedBy", "UpdatedAt") VALUES (1, true, 'admin', '2026-12-01Z')
        ON CONFLICT ("Id") DO UPDATE SET "Paused" = true, "UpdatedBy" = 'admin';
        INSERT INTO scada_audit_events ("Id", "OccurredAt", "Actor", "Operation", "Target", "StatusCode", "Summary")
        VALUES ('80000000-0000-0000-0000-000000000001', '2026-12-01Z', 'admin', '登入', '帳號', 200, '摘要');
        INSERT INTO scada_equipment_control_audit ("Id", "PointId", "Actor", "Source", "Value", "AcceptedAt", "Outcome")
        VALUES ('80000000-0000-0000-0000-000000000002', '40000000-0000-0000-0000-000000000001', 'admin', 'manual', 1,
            '2026-12-01Z', 'success');
        INSERT INTO scada_equipment (id, name, subsystem_id, page_id, icon, revision)
        VALUES ('a0000000-0000-0000-0000-000000000001', '冰水主機', 'hvac', '20000000-0000-0000-0000-000000000001', 'fan', 2);
        INSERT INTO scada_equipment_points (point_id, equipment_id, display_order, off_text, on_text, unit)
        VALUES ('40000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 0, '正常', '跳脫', '');
        INSERT INTO scada_point_alarms (point_id, enabled, condition, text, level)
        VALUES ('40000000-0000-0000-0000-000000000001', true, 'on', '跳脫警報', 1);
        INSERT INTO scada_cameras (id, page_id, number, name, x, y, bearing, field_of_view, revision, url, username,
            protected_password)
        VALUES ('b0000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 1, '大門', 10, 20, 90, 60, 1,
            'rtsp://camera/1', 'viewer', '__CAMERA__');
        INSERT INTO scada_elevator_cameras (equipment_id, revision, url, username, protected_password)
        VALUES ('a0000000-0000-0000-0000-000000000001', 1, 'rtsp://camera/2', 'viewer', '__ELEVATOR__');
        INSERT INTO scada_graphic_pages (subsystem_id, page_id, version, layout)
        VALUES ('hvac', '20000000-0000-0000-0000-000000000001', 3, '{"lights":[]}');
        INSERT INTO scada_graphic_equipment_markers (subsystem_id, page_id, equipment_id, x, y)
        VALUES ('hvac', '20000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 30, 40);
        INSERT INTO scada_control_groups (id, revision, name) VALUES ('c0000000-0000-0000-0000-000000000001', 1, '全部開啟');
        INSERT INTO scada_control_group_members (group_id, position, point_id, value, equipment_name, point_name)
        VALUES ('c0000000-0000-0000-0000-000000000001', 0, '40000000-0000-0000-0000-000000000001', 1, '冰水主機', '跳脫');
        INSERT INTO scada_virtual_buttons (id, revision, name, kind, subsystem_id, scope, page_id)
        VALUES ('d0000000-0000-0000-0000-000000000001', 1, '一鍵啟動', 'button', 'hvac', 'page',
            '20000000-0000-0000-0000-000000000001');
        UPDATE alarm_reactions SET popup = NOT popup;
        """;

    [SkippableFact]
    public async Task UpgradeOnlyRenamesAndDowngradeRestoresEverything()
    {
        await using TemporaryDatabase temporary = await TemporaryDatabase.CreateAsync(BeforeMigration);
        await using ScadaDbContext database = temporary.Open();
        string oldContent = await SeedVersionAsync(database);
        long[] tables = await TablesAsync(database);
        string data = await DataAsync(database, tables);
        string objects = await ObjectsAsync(database, tables);
        string names = await NamesAsync(database, tables);

        await database.Database.MigrateAsync(NamingMigration);

        Assert.Equal(data, await DataAsync(database, tables));
        // 資料表、索引、限制條件與觸發程序的 oid 與實體檔案不變，代表沒有刪除重建
        Assert.Equal(objects, await ObjectsAsync(database, tables));
        Assert.Empty(await UppercaseNamesAsync(database));
        Assert.Empty(await StaleNotNullNamesAsync(database));
        string upgraded = Encoding.UTF8.GetString(Format1Content.Upgrade(Encoding.UTF8.GetBytes(oldContent)));
        Assert.True(await ContentIsAsync(database, upgraded), "遷移與匯入舊專案檔的轉換結果不同");
        await AssertNotifiesAsync(database, "UPDATE scada_managed_schedules SET enabled = enabled");
        await AssertNotifiesAsync(database, "UPDATE scada_equipment_interlock_rules SET enabled = enabled");
        await AssertNotifiesAsync(database, "UPDATE scada_automation_settings SET paused = paused");
        await AssertNotifiesAsync(database, "UPDATE scada_alarm_groups SET category = category");

        // 清掉上面寫入的變更記號，讓資料與升級前可比對
        await database.Database.ExecuteSqlRawAsync("DELETE FROM scada_settings_changes");
        string cleared = await DataAsync(database, tables);
        await database.Database.MigrateAsync(BeforeMigration);

        Assert.Equal(names, await NamesAsync(database, tables));
        Assert.Equal(objects, await ObjectsAsync(database, tables));
        Assert.Equal(cleared, await DataAsync(database, tables));
        Assert.True(await ContentIsAsync(database, oldContent), "Down 沒有還原存檔內容");
    }

    [SkippableFact]
    public async Task VersionSavedBeforeUpgradeRestoresEverySetting()
    {
        await using TemporaryDatabase temporary = await TemporaryDatabase.CreateAsync(BeforeMigration);
        await using ScadaDbContext database = temporary.Open();
        await SeedVersionAsync(database);
        await database.Database.MigrateAsync();
        string saved = await SettingsAsync(database);

        await database.Database.ExecuteSqlRawAsync("""
            UPDATE scada_site_pages SET name = '改過';
            UPDATE scada_equipment SET page_id = NULL, name = '改過';
            DELETE FROM scada_virtual_buttons;
            DELETE FROM scada_graphic_pages;
            DELETE FROM scada_control_groups;
            DELETE FROM scada_cameras;
            DELETE FROM scada_site_subsystem_pages;
            UPDATE scada_site_internal_networks SET description = '改過';
            UPDATE scada_alarm_reactions SET popup = NOT popup;
            UPDATE scada_managed_schedules SET draft = '{{}}', published = NULL, enabled = false;
            UPDATE scada_equipment_interlock_rules SET name = '改過', definition_json = NULL, enabled = false;
            UPDATE scada_automation_settings SET paused = false;
            DELETE FROM scada_alarm_group_members;
            """);
        Assert.NotEqual(saved, await SettingsAsync(database));

        ConfigSnapshot snapshot = new(database);
        Assert.Empty(await snapshot.IncompatibleAsync(default));
        await using (IDbContextTransaction transaction = await database.Database.BeginTransactionAsync())
        {
            await snapshot.LockAsync(Guid.Parse(VersionId), default);
            await snapshot.ReplaceAsync(default);
            await snapshot.RestorePasswordsAsync(Guid.Parse(VersionId), default);
            await transaction.CommitAsync();
        }

        Assert.Equal(saved, await SettingsAsync(database));
        await AssertExportsCurrentFormatAsync(database);
    }

    [SkippableFact]
    public async Task FailedUpgradeLeavesEverythingUnchanged()
    {
        await using TemporaryDatabase temporary = await TemporaryDatabase.CreateAsync(BeforeMigration);
        await using ScadaDbContext database = temporary.Open();
        await SeedVersionAsync(database);
        // 讓改名途中撞名
        await database.Database.ExecuteSqlRawAsync("CREATE TABLE scada_alarm_reaction_revision (id int)");
        long[] tables = await TablesAsync(database);
        string data = await DataAsync(database, tables);
        string names = await NamesAsync(database, tables);

        await Assert.ThrowsAsync<PostgresException>(() => database.Database.MigrateAsync());

        Assert.Equal(data, await DataAsync(database, tables));
        Assert.Equal(names, await NamesAsync(database, tables));
    }

    /// <summary>升級前的存檔匯出為格式 2，且讀回的內容使用目前名稱。</summary>
    private static async Task AssertExportsCurrentFormatAsync(ScadaDbContext database)
    {
        ProjectFile projectFile = new(database, new ProjectPasswords(new CameraSecrets(new EphemeralDataProtectionProvider())));
        (string _, Stream file) = (await projectFile.WriteAsync(Guid.Parse(VersionId), null, default))!.Value;
        await using Stream written = file;
        ProjectFile.Contents? contents = await ProjectFile.ReadAsync(written, "current", DateTimeOffset.UnixEpoch, default);

        Assert.Equal(2, contents?.Manifest.FormatVersion);
        Assert.Contains("\"scada_site_pages\"", contents!.Content, StringComparison.Ordinal);
    }

    [SkippableFact]
    public async Task UpgradeWorksInASchemaWithUppercaseName()
    {
        await using TemporaryDatabase temporary = await TemporaryDatabase.CreateAsync(BeforeMigration, "Scada Site");
        await using ScadaDbContext database = temporary.Open();

        await database.Database.MigrateAsync();

        Assert.Empty(await database.Database.GetPendingMigrationsAsync());
        Assert.Equal("Scada Site", await ScalarAsync(database,
            "SELECT schemaname::text AS \"Value\" FROM pg_tables WHERE tablename = 'scada_site_pages'"));
    }

    /// <summary>寫入舊結構的資料，並以改名前的匯出方式建立一個存檔；回傳存檔內容。</summary>
    internal static async Task<string> SeedVersionAsync(ScadaDbContext database, string camera = "camera", string elevator = "elevator")
    {
        await database.Database.ExecuteSqlRawAsync(Seed.Replace("__CAMERA__", camera).Replace("__ELEVATOR__", elevator).Replace("{", "{{").Replace("}", "}}"));
        Dictionary<string, string> originals = RenamedTables.ToDictionary(item => item.Renamed, item => item.Original);
        string entries = string.Join(" || ", ConfigTables.Included.Select(name => originals.GetValueOrDefault(name, name))
            .Select(name => $"jsonb_build_object('{name}', (SELECT coalesce(jsonb_agg(to_jsonb(entry_row) - 'protected_password'), '[]') "
                + $"FROM {name} AS entry_row))"));
        await database.Database.ExecuteSqlRawAsync($"""
            INSERT INTO scada_config_versions (id, name, kind, saved_by, saved_at, structure, content)
            SELECT '{VersionId}', '升級前', 'manual', 'admin', now(), 'before-rename', {entries}
            """.Replace("{", "{{").Replace("}", "}}"));
        // 舊版存檔時另存以本機金鑰加密的攝影機密碼
        await database.Database.ExecuteSqlRawAsync($"""
            UPDATE scada_config_versions SET camera_passwords = (
                SELECT jsonb_object_agg(key, protected_password) FROM (
                    SELECT 'scada_cameras:' || id AS key, protected_password FROM scada_cameras
                    UNION ALL
                    SELECT 'scada_elevator_cameras:' || equipment_id, protected_password FROM scada_elevator_cameras
                ) AS camera)
            WHERE id = '{VersionId}'
            """);
        await database.Database.ExecuteSqlRawAsync($"""
            INSERT INTO scada_config_version_plans (version_id, plan_id)
            VALUES ('{VersionId}', '10000000-0000-0000-0000-000000000001')
            """);
        return await ScalarAsync(database, $"SELECT content::text AS \"Value\" FROM scada_config_versions WHERE id = '{VersionId}'");
    }

    internal static Task<string> ScalarAsync(ScadaDbContext database, string sql) =>
        database.Database.SqlQueryRaw<string>(sql.Replace("{", "{{").Replace("}", "}}")).SingleAsync();

    private static async Task<long[]> TablesAsync(ScadaDbContext database) => await database.Database.SqlQueryRaw<long>("""
        SELECT oid::bigint AS "Value" FROM pg_class
        WHERE relnamespace = current_schema()::regnamespace AND relkind = 'r' AND relname <> '__EFMigrationsHistory'
            AND relname <> 'scada_alarm_reaction_revision'
        UNION SELECT to_regclass('alarm_reaction_revision')::oid::bigint WHERE to_regclass('alarm_reaction_revision') IS NOT NULL
        """).ToArrayAsync();

    /// <summary>全部資料列，不含存檔（內容會換名稱，另外比對）；以資料表 oid 指定，改名前後可比對。</summary>
    private static async Task<string> DataAsync(ScadaDbContext database, long[] tables)
    {
        StringBuilder data = new();
        foreach (long table in tables.Order())
        {
            string name = await ScalarAsync(database, $"SELECT {table}::oid::regclass::text AS \"Value\"");
            if (name == "scada_config_versions")
            {
                continue;
            }

            data.Append(table).Append(':').AppendLine(await ScalarAsync(database,
                $"SELECT coalesce(string_agg(entry_row::text, ';' ORDER BY entry_row::text), '') AS \"Value\" FROM {name} AS entry_row"));
        }

        return data.ToString();
    }

    /// <summary>不含名稱的結構：實體檔案、中文註解、限制條件、索引與觸發程序的 oid。</summary>
    private static Task<string> ObjectsAsync(ScadaDbContext database, long[] tables) => ScalarAsync(database, $"""
        SELECT string_agg(concat_ws('|', item.oid, pg_relation_filenode(item.oid), obj_description(item.oid, 'pg_class'),
            (SELECT string_agg(concat(attnum, '=', col_description(attrelid, attnum)), ',' ORDER BY attnum)
                FROM pg_attribute WHERE attrelid = item.oid AND attnum > 0 AND NOT attisdropped),
            (SELECT string_agg(concat(oid, contype, confrelid, conindid), ',' ORDER BY oid)
                FROM pg_constraint WHERE conrelid = item.oid),
            (SELECT string_agg(concat(indexrelid, ':', pg_relation_filenode(indexrelid)), ',' ORDER BY indexrelid)
                FROM pg_index WHERE indrelid = item.oid),
            (SELECT string_agg(oid::text, ',' ORDER BY oid) FROM pg_trigger WHERE tgrelid = item.oid)), E'\n' ORDER BY item.oid) AS "Value"
        FROM pg_class AS item WHERE item.oid = ANY (ARRAY[{string.Join(',', tables)}]::bigint[]::oid[])
        """);

    private static Task<string> NamesAsync(ScadaDbContext database, long[] tables) => ScalarAsync(database, $"""
        SELECT string_agg(concat_ws('|', item.relname,
            (SELECT string_agg(attname, ',' ORDER BY attnum) FROM pg_attribute WHERE attrelid = item.oid AND attnum > 0),
            (SELECT string_agg(conname, ',' ORDER BY oid) FROM pg_constraint WHERE conrelid = item.oid),
            (SELECT string_agg(indexrelid::regclass::text, ',' ORDER BY indexrelid) FROM pg_index WHERE indrelid = item.oid)),
            E'\n' ORDER BY item.oid) AS "Value"
        FROM pg_class AS item WHERE item.oid = ANY (ARRAY[{string.Join(',', tables)}]::bigint[]::oid[])
        """);

    private static Task<List<string>> UppercaseNamesAsync(ScadaDbContext database) => database.Database.SqlQueryRaw<string>("""
        WITH history AS (SELECT to_regclass('"__EFMigrationsHistory"') AS id)
        SELECT relname::text AS "Value" FROM pg_class, history WHERE relnamespace = current_schema()::regnamespace
            AND oid <> history.id AND relname <> lower(relname)
            AND NOT EXISTS (SELECT 1 FROM pg_index WHERE indexrelid = pg_class.oid AND indrelid = history.id)
        UNION ALL
        SELECT attname::text FROM pg_attribute JOIN pg_class ON pg_class.oid = attrelid, history
        WHERE relnamespace = current_schema()::regnamespace AND relkind = 'r' AND pg_class.oid <> history.id
            AND attnum > 0 AND NOT attisdropped AND attname <> lower(attname)
        UNION ALL
        SELECT conname::text FROM pg_constraint, history WHERE connamespace = current_schema()::regnamespace
            AND conrelid <> history.id AND conname <> lower(conname)
        """).ToListAsync();

    /// <summary>
    /// PostgreSQL 18 起非空條件有名稱：改名過的資料表與欄位須是「新資料表_新欄位_not_null」，且沒有條件沿用舊資料表名稱。
    /// </summary>
    private static Task<List<string>> StaleNotNullNamesAsync(ScadaDbContext database)
    {
        // site_plans 的內容不在版本內，不列於 RenamedTables
        string[] originals = [.. RenamedTables.Select(item => item.Original), "site_plans"];
        string[] renamed =
        [
            .. RenamedTables.Select(item => item.Renamed), "scada_site_plans", "scada_audit_events", "scada_automation_settings",
            "scada_equipment_control_audit", "scada_equipment_interlock_rules", "scada_equipment_schedule_runs",
            "scada_managed_schedules"
        ];
        return database.Database.SqlQuery<string>($"""
            SELECT entry.conname::text AS "Value"
            FROM pg_constraint AS entry
            JOIN pg_class AS relation ON relation.oid = entry.conrelid
            LEFT JOIN pg_attribute AS attribute ON attribute.attrelid = relation.oid AND attribute.attnum = entry.conkey[1]
            WHERE entry.connamespace = current_schema()::regnamespace
                AND (EXISTS (SELECT 1 FROM unnest({originals}) AS old (name) WHERE starts_with(entry.conname, old.name || '_'))
                    OR entry.contype = 'n' AND relation.relname = ANY ({renamed})
                    AND entry.conname <> relation.relname || '_' || attribute.attname || '_not_null')
            """).ToListAsync();
    }

    private static async Task<bool> ContentIsAsync(ScadaDbContext database, string expected) => await database.Database
        .SqlQuery<bool>($"SELECT content = {expected}::jsonb AS \"Value\" FROM scada_config_versions WHERE id = {Guid.Parse(VersionId)}")
        .SingleAsync();

    private static async Task AssertNotifiesAsync(ScadaDbContext database, string update)
    {
        await database.Database.ExecuteSqlRawAsync("DELETE FROM scada_settings_changes");
        await database.Database.ExecuteSqlRawAsync(update);
        Assert.Equal("1", await ScalarAsync(database,
            "SELECT count(*)::text AS \"Value\" FROM scada_settings_changes WHERE kind = 'settings'"));
    }

    /// <summary>版本範圍內的全部設定；修訂號在退回版本時往上加，不比對。ignored 為另外不比對的欄位。</summary>
    internal static async Task<string> SettingsAsync(ScadaDbContext database, string ignored = "revision")
    {
        StringBuilder settings = new();
        foreach (string table in ConfigTables.Included)
        {
            settings.Append(table).Append(':').AppendLine(await ScalarAsync(database,
                $"SELECT coalesce(jsonb_agg(to_jsonb(entry_row) - 'revision' - '{ignored}' "
                + $"ORDER BY (to_jsonb(entry_row) - 'revision' - '{ignored}')::text), '[]')::text "
                + $"AS \"Value\" FROM {table} AS entry_row"));
        }

        return settings.ToString();
    }
}

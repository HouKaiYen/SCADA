using System.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Scada.Server.Database;

namespace Scada.Server.Modules.ConfigVersions.Snapshots;

/// <summary>
/// 在資料庫內匯出與整份取代工程設定。資料表的欄位、主鍵、外鍵都取自資料庫目錄，新增欄位不需要修改這裡。
/// 資料列的別名以 _row 結尾，避免與資料表的欄位同名而取到欄位值。
/// 參數以交易範圍的設定值（scada.*）傳入，SQL 為固定內容。
/// </summary>
internal sealed class ConfigSnapshot(ScadaDbContext database)
{
    /// <summary>目前設定資料表的結構版號：由資料表、欄位、型別與可否為空算出，結構一有變動就不同。</summary>
    public async Task<string> StructureAsync(CancellationToken token)
    {
        string[] tables = ConfigTables.Included;
        return await database.Database.SqlQuery<string>($"""
            SELECT md5(string_agg(concat_ws(' ', table_name, column_name, data_type, udt_name, is_nullable), ','
                ORDER BY table_name COLLATE "C", column_name COLLATE "C")) AS "Value"
            FROM information_schema.columns
            WHERE table_schema = current_schema() AND table_name = ANY({tables})
            """).SingleAsync(token);
    }

    /// <summary>
    /// 結構與目前不同、且內容無法套用的版本：含有目前沒有的設定（資料表，或有值的欄位），或缺少沒有預設值的必要欄位。
    /// 只缺少後來新增的設定時可以套用，由 <see cref="ReplaceAsync"/> 補上預設值。
    /// </summary>
    public async Task<Guid[]> IncompatibleAsync(CancellationToken token)
    {
        string[] tables = ConfigTables.Included;
        string[] secrets = ConfigTables.SecretColumns;
        string structure = await StructureAsync(token);
        return await database.Database.SqlQuery<Guid>($"""
            WITH fields AS MATERIALIZED (
                SELECT table_name::text, column_name::text, is_nullable = 'NO' AND column_default IS NULL
                    AND is_identity = 'NO' AND is_generated = 'NEVER' AND NOT column_name = ANY({secrets}) AS required
                FROM information_schema.columns
                WHERE table_schema = current_schema() AND table_name = ANY({tables})
            ), saved_rows AS MATERIALIZED (
                SELECT saved.id, entry.key AS table_name, item.value AS content
                FROM scada_config_versions AS saved, jsonb_each(saved.content) AS entry, jsonb_array_elements(entry.value) AS item
                WHERE saved.structure <> {structure}
            ), saved_fields AS (
                SELECT id, table_name, field.key AS column_name
                FROM saved_rows, jsonb_each(content) AS field WHERE field.value <> 'null'
                GROUP BY id, table_name, field.key
            )
            SELECT id AS "Value" FROM saved_fields
            WHERE NOT EXISTS (SELECT 1 FROM fields WHERE fields.table_name = saved_fields.table_name
                AND fields.column_name = saved_fields.column_name)
            UNION
            SELECT id FROM saved_rows JOIN fields USING (table_name)
            WHERE required AND coalesce(content -> column_name, 'null') = 'null'
            """).ToArrayAsync(token);
    }

    /// <summary>新增一個版本並填入目前的設定；所有資料表取自同一個時間點。</summary>
    public async Task SaveAsync(ConfigVersion version, CancellationToken token)
    {
        await using IDbContextTransaction transaction =
            await database.Database.BeginTransactionAsync(IsolationLevel.RepeatableRead, token);
        database.Add(version);
        await database.SaveChangesAsync(token);
        await UseVersionAsync(version.Id, token);
        await database.Database.ExecuteSqlRawAsync(Export, token);
        await database.Database.ExecuteSqlAsync($"""
            UPDATE scada_config_versions SET camera_passwords = (
                SELECT coalesce(jsonb_object_agg(key, protected_password), jsonb_build_object()) FROM (
                    SELECT 'scada_cameras:' || id AS key, protected_password FROM scada_cameras
                    UNION ALL
                    SELECT 'scada_elevator_cameras:' || equipment_id, protected_password FROM scada_elevator_cameras
                ) AS camera WHERE protected_password IS NOT NULL)
            WHERE id = {version.Id}
            """, token);
        await database.Database.ExecuteSqlAsync($"""
            INSERT INTO scada_config_version_plans (version_id, plan_id)
            SELECT DISTINCT {version.Id}::uuid, plan_id FROM scada_site_pages WHERE plan_id IS NOT NULL
            """, token);
        await transaction.CommitAsync(token);
        database.ChangeTracker.Clear();
    }

    /// <summary>鎖住全部設定資料表，等進行中的讀寫完成；須在取代設定的交易一開始呼叫。</summary>
    public async Task LockAsync(Guid versionId, CancellationToken token)
    {
        await UseVersionAsync(versionId, token);
        await database.Database.ExecuteSqlRawAsync(Lock, token);
    }

    /// <summary>版本裡沒有、退回後會移除的資料列識別碼。</summary>
    public async Task<Guid[]> RemovedAsync(string table, Guid versionId, CancellationToken token) => table switch
    {
        "scada_points" => await database.Database.SqlQuery<Guid>($"""
            SELECT id AS "Value" FROM scada_points WHERE NOT id IN (
                SELECT (item ->> 'id')::uuid FROM scada_config_versions AS version,
                    jsonb_array_elements(version.content -> 'scada_points') AS item WHERE version.id = {versionId})
            """).ToArrayAsync(token),
        "scada_alarm_rules" => await database.Database.SqlQuery<Guid>($"""
            SELECT id AS "Value" FROM scada_alarm_rules WHERE NOT id IN (
                SELECT (item ->> 'id')::uuid FROM scada_config_versions AS version,
                    jsonb_array_elements(version.content -> 'scada_alarm_rules') AS item WHERE version.id = {versionId})
            """).ToArrayAsync(token),
        _ => throw new ArgumentOutOfRangeException(nameof(table))
    };

    /// <summary>以版本的內容整份取代目前的設定；須在 <see cref="LockAsync"/> 之後、同一筆交易內呼叫。</summary>
    public Task ReplaceAsync(CancellationToken token) => database.Database.ExecuteSqlRawAsync(Replace, token);

    /// <summary>退回時重新建立的攝影機沒有密碼，以版本保存的密碼補上；仍有密碼的攝影機不變。</summary>
    public Task RestorePasswordsAsync(Guid versionId, CancellationToken token) => database.Database.ExecuteSqlAsync($"""
        WITH saved AS MATERIALIZED (
            SELECT entry.key, entry.value FROM scada_config_versions AS version, jsonb_each_text(version.camera_passwords) AS entry
            WHERE version.id = {versionId}
        ), cameras AS (
            UPDATE scada_cameras AS camera SET protected_password = saved.value FROM saved
            WHERE saved.key = 'scada_cameras:' || camera.id AND camera.protected_password IS NULL
        )
        UPDATE scada_elevator_cameras AS camera SET protected_password = saved.value FROM saved
        WHERE saved.key = 'scada_elevator_cameras:' || camera.equipment_id AND camera.protected_password IS NULL
        """, token);

    private async Task UseVersionAsync(Guid versionId, CancellationToken token)
    {
        string tables = string.Join(',', ConfigTables.Included);
        string secrets = string.Join(',', ConfigTables.SecretColumns);
        await database.Database.ExecuteSqlAsync($"""
            SELECT set_config('scada.version_id', {versionId.ToString()}, true),
                set_config('scada.config_tables', {tables}, true), set_config('scada.secret_columns', {secrets}, true)
            """, token);
    }

    private const string Export = """
        DO $$
        DECLARE
            secrets text[] := string_to_array(current_setting('scada.secret_columns'), ',');
            contents jsonb := jsonb_build_object();
            entries jsonb;
            name text;
        BEGIN
            FOREACH name IN ARRAY string_to_array(current_setting('scada.config_tables'), ',') LOOP
                EXECUTE format('SELECT coalesce(jsonb_agg(to_jsonb(exported_row) - $1), ''[]'') FROM %I AS exported_row', name)
                    INTO entries USING secrets;
                contents := contents || jsonb_build_object(name, entries);
            END LOOP;
            UPDATE scada_config_versions SET content = contents WHERE id = current_setting('scada.version_id')::uuid;
        END $$
        """;

    private const string Lock = """
        DO $$
        DECLARE
            names text;
        BEGIN
            SELECT string_agg(quote_ident(name), ', ' ORDER BY name) INTO names
            FROM unnest(string_to_array(current_setting('scada.config_tables'), ',')) AS name;
            SET LOCAL lock_timeout = '10s';
            EXECUTE 'LOCK TABLE ' || names || ' IN ACCESS EXCLUSIVE MODE';
        END $$
        """;

    /// <summary>
    /// 設定資料表之間的外鍵與其他唯一索引先移除、最後照原定義建回：取代途中不必管先後順序，也不會連帶刪除，
    /// 建回時由資料庫檢查整份內容是否一致。被歷史與執行紀錄引用的資料表只增刪改有差異的列，讓紀錄保持關聯。
    /// 有修訂號的列改變時修訂號往上加，仍開著舊畫面的人儲存時會被擋下。
    /// </summary>
    private const string Replace = """
        DO $$
        DECLARE
            names text[] := string_to_array(current_setting('scada.config_tables'), ',');
            secrets text[] := string_to_array(current_setting('scada.secret_columns'), ',');
            tables oid[];
            contents jsonb;
            entries jsonb;
            name text;
            command text;
            fields text;
            assignments text;
            matching text;
            in_place boolean;
            present text[];
            untouched text[];
        BEGIN
            SELECT content INTO STRICT contents FROM scada_config_versions
            WHERE id = current_setting('scada.version_id')::uuid;
            SELECT array_agg(item::regclass::oid) INTO tables FROM unnest(names) AS item;

            CREATE TEMP TABLE config_definitions ON COMMIT DROP AS
                SELECT 1 AS step, format('ALTER TABLE %s DROP CONSTRAINT %I', conrelid::regclass, conname) AS removal,
                    format('ALTER TABLE %s ADD CONSTRAINT %I %s', conrelid::regclass, conname, pg_get_constraintdef(oid)) AS creation
                FROM pg_constraint
                WHERE contype = 'f' AND conrelid = ANY (tables) AND confrelid = ANY (tables)
                UNION ALL
                SELECT 2, format('DROP INDEX %s', indexrelid::regclass), pg_get_indexdef(indexrelid)
                FROM pg_index
                WHERE indrelid = ANY (tables) AND indisunique
                    AND NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conindid = indexrelid AND contype IN ('p', 'u'));
            FOR command IN SELECT removal FROM config_definitions ORDER BY step LOOP
                EXECUTE command;
            END LOOP;

            FOREACH name IN ARRAY names LOOP
                entries := contents -> name;
                -- 較舊的版本沒有這張資料表時，保留目前的內容
                CONTINUE WHEN entries IS NULL;
                -- 較舊的版本沒有的欄位：新增的列用預設值，既有的列保留目前的值
                SELECT coalesce(array_agg(DISTINCT key), ARRAY[]::text[]) INTO present
                FROM jsonb_array_elements(entries) AS item, jsonb_object_keys(item) AS key;
                SELECT coalesce(array_agg(attname::text), ARRAY[]::text[]) INTO untouched FROM pg_attribute
                WHERE attrelid = name::regclass AND attnum > 0 AND NOT attisdropped
                    AND (attname = ANY (secrets) OR NOT attname = ANY (present));
                SELECT string_agg(quote_ident(attname), ', ' ORDER BY attnum) FILTER (WHERE NOT attname = ANY (untouched)),
                    string_agg(CASE WHEN lower(attname) IN ('revision', 'version')
                        THEN format('%1$I = greatest(current_row.%1$I, saved_row.%1$I) + 1', attname)
                        ELSE format('%1$I = saved_row.%1$I', attname) END, ', ')
                        FILTER (WHERE NOT attname = ANY (untouched) AND attidentity = ''),
                    bool_or(attname = ANY (secrets) OR lower(attname) IN ('revision', 'version'))
                INTO fields, assignments, in_place
                FROM pg_attribute
                WHERE attrelid = name::regclass AND attnum > 0 AND NOT attisdropped AND attgenerated = '';
                in_place := in_place OR EXISTS (SELECT 1 FROM pg_constraint
                    WHERE contype = 'f' AND confrelid = name::regclass AND NOT conrelid = ANY (tables));

                IF in_place THEN
                    SELECT string_agg(format('current_row.%1$I = saved_row.%1$I', attname), ' AND ') INTO matching
                    FROM pg_constraint JOIN pg_attribute ON attrelid = conrelid AND attnum = ANY (conkey)
                    WHERE conrelid = name::regclass AND contype = 'p';
                    EXECUTE format('DELETE FROM %1$I AS current_row WHERE NOT EXISTS (
                        SELECT 1 FROM jsonb_populate_recordset(NULL::%1$I, $1) AS saved_row WHERE %2$s)', name, matching)
                        USING entries;
                    -- 版本內這張表是空的時，沒有欄位也沒有列要更新
                    IF assignments IS NOT NULL THEN
                        EXECUTE format('UPDATE %1$I AS current_row SET %2$s FROM jsonb_populate_recordset(NULL::%1$I, $1) AS saved_row
                            WHERE %3$s AND to_jsonb(current_row) - $2 IS DISTINCT FROM to_jsonb(saved_row) - $2',
                            name, assignments, matching) USING entries, untouched;
                    END IF;
                ELSE
                    EXECUTE format('DELETE FROM %I', name);
                END IF;
                CONTINUE WHEN fields IS NULL;
                EXECUTE format('INSERT INTO %1$I (%2$s) OVERRIDING SYSTEM VALUE
                    SELECT %2$s FROM jsonb_populate_recordset(NULL::%1$I, $1) ON CONFLICT DO NOTHING', name, fields)
                    USING entries;
            END LOOP;

            FOR command IN SELECT creation FROM config_definitions ORDER BY step DESC LOOP
                EXECUTE command;
            END LOOP;
        END $$
        """;
}

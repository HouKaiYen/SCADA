using System.Text.Json;

namespace Scada.Server.Modules.ConfigVersions.ProjectFiles;

/// <summary>
/// 格式 1 的專案檔使用改名前的資料表與欄位名稱；匯入時換成目前的名稱。只轉換資料表鍵與資料列最上層欄位鍵，
/// 不進入 JSON 欄位內部。資料庫內的存檔由 UnifyDatabaseNames 遷移以相同對照轉換。
/// </summary>
internal static class Format1Content
{
    private static readonly Dictionary<string, string> Tables = new(StringComparer.Ordinal)
    {
        ["alarm_reactions"] = "scada_alarm_reactions",
        ["alarm_reaction_revision"] = "scada_alarm_reaction_revision",
        ["site_configuration"] = "scada_site_configuration",
        ["site_internal_networks"] = "scada_site_internal_networks",
        ["site_pages"] = "scada_site_pages",
        ["site_subsystems"] = "scada_site_subsystems",
        ["site_subsystem_pages"] = "scada_site_subsystem_pages"
    };

    private static readonly Dictionary<string, Dictionary<string, string>> Columns = new(StringComparer.Ordinal)
    {
        ["scada_automation_settings"] = new(StringComparer.Ordinal)
        {
            ["Id"] = "id",
            ["Paused"] = "paused",
            ["UpdatedAt"] = "updated_at",
            ["UpdatedBy"] = "updated_by"
        },
        ["scada_equipment_interlock_rules"] = new(StringComparer.Ordinal)
        {
            ["Id"] = "id",
            ["DefinitionJson"] = "definition_json",
            ["DraftJson"] = "draft_json",
            ["Enabled"] = "enabled",
            ["LastTriggeredAt"] = "last_triggered_at",
            ["Name"] = "name",
            ["PausedReason"] = "paused_reason",
            ["Revision"] = "revision",
            ["RunVersion"] = "run_version",
            ["RuntimeStateJson"] = "runtime_state_json"
        },
        ["scada_managed_schedules"] = new(StringComparer.Ordinal)
        {
            ["Id"] = "id",
            ["Draft"] = "draft",
            ["EffectiveAt"] = "effective_at",
            ["Enabled"] = "enabled",
            ["Published"] = "published",
            ["Revision"] = "revision"
        }
    };

    /// <summary>回傳換成目前名稱的內容；不是預期形狀的部分原樣保留，由後續的內容檢查拒絕。</summary>
    public static byte[] Upgrade(byte[] content)
    {
        using JsonDocument document = JsonDocument.Parse(content);
        if (document.RootElement.ValueKind != JsonValueKind.Object)
        {
            return content;
        }

        using MemoryStream output = new();
        using (Utf8JsonWriter writer = new(output))
        {
            writer.WriteStartObject();
            foreach (JsonProperty table in document.RootElement.EnumerateObject())
            {
                string name = Tables.GetValueOrDefault(table.Name, table.Name);
                writer.WritePropertyName(name);
                if (Columns.TryGetValue(name, out Dictionary<string, string>? columns)
                    && table.Value.ValueKind == JsonValueKind.Array)
                {
                    WriteRows(writer, table.Value, columns);
                }
                else
                {
                    table.Value.WriteTo(writer);
                }
            }

            writer.WriteEndObject();
        }

        return output.ToArray();
    }

    private static void WriteRows(Utf8JsonWriter writer, JsonElement rows, Dictionary<string, string> columns)
    {
        writer.WriteStartArray();
        foreach (JsonElement row in rows.EnumerateArray())
        {
            if (row.ValueKind != JsonValueKind.Object)
            {
                row.WriteTo(writer);
                continue;
            }

            writer.WriteStartObject();
            foreach (JsonProperty field in row.EnumerateObject())
            {
                writer.WritePropertyName(columns.GetValueOrDefault(field.Name, field.Name));
                field.Value.WriteTo(writer);
            }

            writer.WriteEndObject();
        }

        writer.WriteEndArray();
    }
}

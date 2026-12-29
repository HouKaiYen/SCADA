namespace Scada.Server.Modules.ConfigVersions.Snapshots;

/// <summary>
/// 版本範圍：哪些資料表是工程設定。新增資料表時須歸入其中一類，單元測試會檢查沒有遺漏。
/// </summary>
internal static class ConfigTables
{
    /// <summary>隨版本整份儲存與取代的工程設定。</summary>
    public static readonly string[] Included =
    [
        // 案場
        "scada_site_configuration", "scada_site_internal_networks", "scada_site_pages", "scada_site_subsystems", "scada_site_subsystem_pages",
        // 通訊與位址
        "scada_modbus_connections", "scada_devices", "scada_modbus_devices", "scada_bacnet_devices", "scada_points",
        "scada_modbus_points", "scada_bacnet_points", "scada_point_bindings", "scada_point_decoding",
        "scada_point_decoding_sources",
        // 設備與點位
        "scada_equipment", "scada_equipment_points", "scada_equipment_placements", "scada_equipment_card_cells",
        "scada_equipment_lighting", "scada_equipment_dimmer_steps", "scada_equipment_color_temp_steps",
        "scada_point_states", "scada_point_placements",
        // 警報
        "scada_point_alarms", "scada_alarm_rules", "scada_alarm_sources", "scada_alarm_groups",
        "scada_alarm_group_members", "scada_alarm_group_revision", "scada_alarm_reactions", "scada_alarm_reaction_revision",
        // 圖控與攝影機
        "scada_graphic_settings", "scada_graphic_pages", "scada_graphic_equipment_markers", "scada_graphic_point_markers",
        "scada_cameras", "scada_elevator_cameras", "scada_equipment_alarm_cameras",
        // 排程、連動與虛擬按鍵
        "scada_automation_settings", "scada_managed_schedules", "scada_equipment_interlock_rules", "scada_control_groups",
        "scada_control_group_members", "scada_virtual_buttons",
        // 能源與可靠度
        "scada_meters", "scada_meter_items", "scada_meter_points", "scada_meter_card_orders", "scada_meter_card_positions",
        "scada_meter_sampling_defaults", "scada_virtual_meters", "scada_virtual_meter_members", "scada_tariff_settings",
        "scada_tariff_shown_plans", "scada_tariff_rate_plans", "scada_tariff_rate_versions", "scada_tariff_rates",
        "scada_demand_shedding_settings", "scada_demand_shedding_stages", "scada_demand_shedding_devices",
        "scada_reliability_bindings"
    ];

    /// <summary>專案檔一定要有的資料表；缺少時無法判斷哪些點位與規則要保留，不可當成較舊的軟體。</summary>
    public static readonly string[] Essential = ["scada_site_pages", "scada_points", "scada_alarm_rules"];

    /// <summary>不隨版本改變的資料表與原因。</summary>
    public static readonly IReadOnlyDictionary<string, string> Excluded = new Dictionary<string, string>
    {
        ["scada_accounts"] = "帳號含密碼",
        ["scada_roles"] = "權限只由管理員管理，工程人員不可藉由退回版本改變",
        ["scada_role_subsystem_grants"] = "同角色",
        ["scada_role_switches"] = "同角色",
        ["scada_role_equipment_exceptions"] = "同角色",
        ["scada_role_equipment_exception_actions"] = "同角色",
        ["scada_offline_license"] = "授權",
        ["scada_device_categories"] = "系統內建清單",
        ["scada_config_versions"] = "版本本身",
        ["scada_config_version_plans"] = "版本本身",
        ["scada_device_templates"] = "這套系統共用的設備設定檔，不是案場設定；還原存檔不應讓後來做好的設定檔消失",
        ["scada_device_template_points"] = "同設備設定檔",
        ["scada_communication_module_templates"] = "同設備設定檔，為這套系統共用",
        ["scada_site_plans"] = "圖檔上傳後不會改變，版本只記錄用到哪幾張並保留圖檔",
        ["scada_audit_events"] = "稽核紀錄",
        ["scada_point_samples"] = "歷史讀值",
        ["scada_settings_changes"] = "變更記號，由資料庫自動寫入",
        ["scada_point_hours"] = "歷史讀值的統計",
        ["scada_point_recordings"] = "歷史讀值的記錄時段",
        ["scada_reliability_carryovers"] = "歷史讀值的累計",
        ["scada_history_retention"] = "縮短期限會刪除讀值，不可因退回版本或匯入專案檔改變",
        ["scada_point_arming"] = "執行狀態：警報開關",
        ["scada_alarm_events"] = "警報事件",
        ["scada_equipment_control_audit"] = "控制紀錄",
        ["scada_equipment_schedule_runs"] = "執行紀錄",
        ["scada_virtual_button_states"] = "執行狀態",
        ["scada_demand_shedding_active"] = "執行狀態",
        ["scada_demand_shedding_commands"] = "執行紀錄",
        ["scada_demand_shedding_events"] = "執行紀錄",
        ["scada_meter_comparisons"] = "個人偏好",
        ["scada_meter_comparison_subjects"] = "個人偏好"
    };

    /// <summary>不存入版本的機密欄位；退回時仍存在的資料列保留目前的內容，重新建立的資料列為空，須重新輸入。</summary>
    public static readonly string[] SecretColumns = ["protected_password"];
}

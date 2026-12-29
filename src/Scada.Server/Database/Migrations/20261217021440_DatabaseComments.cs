using System;
using System.Net;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Scada.Server.Database.Migrations
{
    /// <inheritdoc />
    public partial class DatabaseComments : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AlterTable(
                name: "scada_roles",
                comment: "角色");

            migrationBuilder.AlterTable(
                name: "scada_role_grants",
                comment: "角色權限：角色對某資源可執行的動作");

            migrationBuilder.AlterTable(
                name: "scada_reliability_bindings",
                comment: "設備妥善率的判斷點位設定");

            migrationBuilder.AlterTable(
                name: "scada_points",
                comment: "點位：原始點位（通訊位址）或計算點位（由解碼產生）");

            migrationBuilder.AlterTable(
                name: "scada_point_samples",
                comment: "點位取樣歷史");

            migrationBuilder.AlterTable(
                name: "scada_point_decoding",
                comment: "點位解碼規則：由原始點位換算出此點位的值");

            migrationBuilder.AlterTable(
                name: "scada_point_bindings",
                comment: "點位綁定的位址字串");

            migrationBuilder.AlterTable(
                name: "scada_point_binding_changes",
                comment: "點位位址變更紀錄");

            migrationBuilder.AlterTable(
                name: "scada_offline_license",
                comment: "離線授權（單列）");

            migrationBuilder.AlterTable(
                name: "scada_modbus_points",
                comment: "Modbus 點位位址");

            migrationBuilder.AlterTable(
                name: "scada_modbus_devices",
                comment: "Modbus 站號：設備所用的連線與 Unit ID");

            migrationBuilder.AlterTable(
                name: "scada_modbus_connections",
                comment: "Modbus 連線：TCP 主機或 RTU 序列埠");

            migrationBuilder.AlterTable(
                name: "scada_managed_schedules",
                comment: "排程");

            migrationBuilder.AlterTable(
                name: "scada_graphic_pages",
                comment: "圖控頁面");

            migrationBuilder.AlterTable(
                name: "scada_equipment_schedule_runs",
                comment: "排程執行紀錄：每個排程時間點一筆，避免重複執行");

            migrationBuilder.AlterTable(
                name: "scada_equipment_interlock_rules",
                comment: "連動規則");

            migrationBuilder.AlterTable(
                name: "scada_equipment_control_audit",
                comment: "設備控制紀錄：每個受理的控制指令一筆");

            migrationBuilder.AlterTable(
                name: "scada_devices",
                comment: "設備（通訊站號或通訊模組）");

            migrationBuilder.AlterTable(
                name: "scada_device_categories",
                comment: "設備類別");

            migrationBuilder.AlterTable(
                name: "scada_demand_simulation_runs",
                comment: "需量卸載模擬的執行紀錄");

            migrationBuilder.AlterTable(
                name: "scada_bacnet_points",
                comment: "BACnet 點位對應的物件與屬性");

            migrationBuilder.AlterTable(
                name: "scada_bacnet_devices",
                comment: "BACnet/IP 設備的連線位址");

            migrationBuilder.AlterTable(
                name: "scada_audit_events",
                comment: "操作稽核紀錄");

            migrationBuilder.AlterTable(
                name: "scada_alarm_sources",
                comment: "警報來源：規則依哪些點位判斷");

            migrationBuilder.AlterTable(
                name: "scada_alarm_rules",
                comment: "警報規則");

            migrationBuilder.AlterTable(
                name: "scada_alarm_events",
                comment: "警報事件：每次發生一筆");

            migrationBuilder.AlterTable(
                name: "scada_accounts",
                comment: "登入帳號");

            migrationBuilder.AlterColumn<string>(
                name: "name",
                table: "scada_roles",
                type: "character varying(160)",
                maxLength: 160,
                nullable: false,
                comment: "角色名稱",
                oldClrType: typeof(string),
                oldType: "character varying(160)",
                oldMaxLength: 160);

            migrationBuilder.AlterColumn<bool>(
                name: "is_built_in",
                table: "scada_roles",
                type: "boolean",
                nullable: false,
                comment: "是否為系統內建角色（不可刪除）",
                oldClrType: typeof(bool),
                oldType: "boolean");

            migrationBuilder.AlterColumn<string>(
                name: "id",
                table: "scada_roles",
                type: "character varying(64)",
                maxLength: 64,
                nullable: false,
                comment: "角色代碼",
                oldClrType: typeof(string),
                oldType: "character varying(64)",
                oldMaxLength: 64);

            migrationBuilder.AlterColumn<string>(
                name: "action",
                table: "scada_role_grants",
                type: "character varying(64)",
                maxLength: 64,
                nullable: false,
                comment: "允許的動作",
                oldClrType: typeof(string),
                oldType: "character varying(64)",
                oldMaxLength: 64);

            migrationBuilder.AlterColumn<string>(
                name: "resource_id",
                table: "scada_role_grants",
                type: "character varying(128)",
                maxLength: 128,
                nullable: false,
                comment: "資源識別碼，例如設備 ID",
                oldClrType: typeof(string),
                oldType: "character varying(128)",
                oldMaxLength: 128);

            migrationBuilder.AlterColumn<string>(
                name: "resource_type",
                table: "scada_role_grants",
                type: "character varying(64)",
                maxLength: 64,
                nullable: false,
                comment: "資源類型，例如 manual-control",
                oldClrType: typeof(string),
                oldType: "character varying(64)",
                oldMaxLength: 64);

            migrationBuilder.AlterColumn<string>(
                name: "role_id",
                table: "scada_role_grants",
                type: "character varying(64)",
                maxLength: 64,
                nullable: false,
                comment: "角色代碼",
                oldClrType: typeof(string),
                oldType: "character varying(64)",
                oldMaxLength: 64);

            migrationBuilder.AlterColumn<int>(
                name: "valid_for_seconds",
                table: "scada_reliability_bindings",
                type: "integer",
                nullable: false,
                comment: "取樣值的有效秒數，逾時視為未知",
                oldClrType: typeof(int),
                oldType: "integer");

            migrationBuilder.AlterColumn<double>(
                name: "operating_value",
                table: "scada_reliability_bindings",
                type: "double precision",
                nullable: false,
                comment: "點位等於此值時視為運轉",
                oldClrType: typeof(double),
                oldType: "double precision");

            migrationBuilder.AlterColumn<Guid>(
                name: "operating_point_id",
                table: "scada_reliability_bindings",
                type: "uuid",
                nullable: false,
                comment: "運轉狀態點位識別碼",
                oldClrType: typeof(Guid),
                oldType: "uuid");

            migrationBuilder.AlterColumn<double>(
                name: "fault_value",
                table: "scada_reliability_bindings",
                type: "double precision",
                nullable: false,
                comment: "點位等於此值時視為故障",
                oldClrType: typeof(double),
                oldType: "double precision");

            migrationBuilder.AlterColumn<Guid>(
                name: "fault_point_id",
                table: "scada_reliability_bindings",
                type: "uuid",
                nullable: false,
                comment: "故障點位識別碼",
                oldClrType: typeof(Guid),
                oldType: "uuid");

            migrationBuilder.AlterColumn<DateTime>(
                name: "effective_at",
                table: "scada_reliability_bindings",
                type: "timestamp with time zone",
                nullable: false,
                comment: "設定生效時間",
                oldClrType: typeof(DateTime),
                oldType: "timestamp with time zone");

            migrationBuilder.AlterColumn<Guid>(
                name: "device_id",
                table: "scada_reliability_bindings",
                type: "uuid",
                nullable: false,
                comment: "設備識別碼",
                oldClrType: typeof(Guid),
                oldType: "uuid");

            migrationBuilder.AlterColumn<string>(
                name: "name",
                table: "scada_points",
                type: "text",
                nullable: false,
                comment: "點位名稱",
                oldClrType: typeof(string),
                oldType: "text");

            migrationBuilder.AlterColumn<bool>(
                name: "is_calculated",
                table: "scada_points",
                type: "boolean",
                nullable: false,
                defaultValue: false,
                comment: "是否為計算點位（不計入額度）",
                oldClrType: typeof(bool),
                oldType: "boolean",
                oldDefaultValue: false);

            migrationBuilder.AlterColumn<bool>(
                name: "enabled",
                table: "scada_points",
                type: "boolean",
                nullable: false,
                defaultValue: false,
                comment: "是否啟用（啟用才採集並計入額度）",
                oldClrType: typeof(bool),
                oldType: "boolean",
                oldDefaultValue: false);

            migrationBuilder.AlterColumn<Guid>(
                name: "device_id",
                table: "scada_points",
                type: "uuid",
                nullable: false,
                comment: "所屬設備識別碼",
                oldClrType: typeof(Guid),
                oldType: "uuid");

            migrationBuilder.AlterColumn<Guid>(
                name: "id",
                table: "scada_points",
                type: "uuid",
                nullable: false,
                defaultValueSql: "gen_random_uuid()",
                comment: "點位識別碼",
                oldClrType: typeof(Guid),
                oldType: "uuid",
                oldDefaultValueSql: "gen_random_uuid()");

            migrationBuilder.AlterColumn<double>(
                name: "value",
                table: "scada_point_samples",
                type: "double precision",
                nullable: true,
                comment: "取樣值；品質不是 good 時為空",
                oldClrType: typeof(double),
                oldType: "double precision",
                oldNullable: true);

            migrationBuilder.AlterColumn<string>(
                name: "quality",
                table: "scada_point_samples",
                type: "text",
                nullable: false,
                comment: "資料品質：good 正常、communicationLost 通訊中斷、indeterminate 無法判定",
                oldClrType: typeof(string),
                oldType: "text");

            migrationBuilder.AlterColumn<DateTime>(
                name: "sampled_at",
                table: "scada_point_samples",
                type: "timestamp with time zone",
                nullable: false,
                comment: "取樣時間",
                oldClrType: typeof(DateTime),
                oldType: "timestamp with time zone");

            migrationBuilder.AlterColumn<Guid>(
                name: "point_id",
                table: "scada_point_samples",
                type: "uuid",
                nullable: false,
                comment: "點位識別碼",
                oldClrType: typeof(Guid),
                oldType: "uuid");

            migrationBuilder.AlterColumn<int>(
                name: "revision",
                table: "scada_point_decoding",
                type: "integer",
                nullable: false,
                comment: "修訂號，儲存時比對以偵測多人同時修改",
                oldClrType: typeof(int),
                oldType: "integer");

            migrationBuilder.AlterColumn<string>(
                name: "definition",
                table: "scada_point_decoding",
                type: "jsonb",
                nullable: false,
                comment: "解碼規則內容（模式、來源、格式、位元等）",
                oldClrType: typeof(string),
                oldType: "jsonb");

            migrationBuilder.AlterColumn<Guid>(
                name: "point_id",
                table: "scada_point_decoding",
                type: "uuid",
                nullable: false,
                comment: "點位識別碼（解碼後的點位）",
                oldClrType: typeof(Guid),
                oldType: "uuid");

            migrationBuilder.AlterColumn<string>(
                name: "address",
                table: "scada_point_bindings",
                type: "text",
                nullable: false,
                comment: "位址字串",
                oldClrType: typeof(string),
                oldType: "text");

            migrationBuilder.AlterColumn<Guid>(
                name: "point_id",
                table: "scada_point_bindings",
                type: "uuid",
                nullable: false,
                comment: "點位識別碼",
                oldClrType: typeof(Guid),
                oldType: "uuid");

            migrationBuilder.AlterColumn<string>(
                name: "PreviousAddress",
                table: "scada_point_binding_changes",
                type: "text",
                nullable: false,
                comment: "變更前位址",
                oldClrType: typeof(string),
                oldType: "text");

            migrationBuilder.AlterColumn<Guid>(
                name: "PointId",
                table: "scada_point_binding_changes",
                type: "uuid",
                nullable: false,
                comment: "點位識別碼",
                oldClrType: typeof(Guid),
                oldType: "uuid");

            migrationBuilder.AlterColumn<DateTimeOffset>(
                name: "ChangedAt",
                table: "scada_point_binding_changes",
                type: "timestamp with time zone",
                nullable: false,
                comment: "變更時間",
                oldClrType: typeof(DateTimeOffset),
                oldType: "timestamp with time zone");

            migrationBuilder.AlterColumn<string>(
                name: "Address",
                table: "scada_point_binding_changes",
                type: "text",
                nullable: false,
                comment: "變更後位址",
                oldClrType: typeof(string),
                oldType: "text");

            migrationBuilder.AlterColumn<string>(
                name: "Actor",
                table: "scada_point_binding_changes",
                type: "text",
                nullable: false,
                comment: "變更者帳號",
                oldClrType: typeof(string),
                oldType: "text");

            migrationBuilder.AlterColumn<Guid>(
                name: "Id",
                table: "scada_point_binding_changes",
                type: "uuid",
                nullable: false,
                comment: "紀錄識別碼",
                oldClrType: typeof(Guid),
                oldType: "uuid");

            migrationBuilder.AlterColumn<string>(
                name: "signature",
                table: "scada_offline_license",
                type: "text",
                nullable: false,
                comment: "授權內容的數位簽章",
                oldClrType: typeof(string),
                oldType: "text");

            migrationBuilder.AlterColumn<string>(
                name: "payload",
                table: "scada_offline_license",
                type: "text",
                nullable: false,
                comment: "授權內容",
                oldClrType: typeof(string),
                oldType: "text");

            migrationBuilder.AlterColumn<bool>(
                name: "singleton",
                table: "scada_offline_license",
                type: "boolean",
                nullable: false,
                defaultValueSql: "true",
                comment: "固定為 true，確保只有一列",
                oldClrType: typeof(bool),
                oldType: "boolean",
                oldDefaultValueSql: "true");

            migrationBuilder.AlterColumn<string>(
                name: "area",
                table: "scada_modbus_points",
                type: "text",
                nullable: false,
                comment: "位址區：coil、discreteInput、inputRegister、holdingRegister",
                oldClrType: typeof(string),
                oldType: "text");

            migrationBuilder.AlterColumn<int>(
                name: "address",
                table: "scada_modbus_points",
                type: "integer",
                nullable: false,
                comment: "位址，0 起算，0–65535",
                oldClrType: typeof(int),
                oldType: "integer");

            migrationBuilder.AlterColumn<Guid>(
                name: "point_id",
                table: "scada_modbus_points",
                type: "uuid",
                nullable: false,
                comment: "點位識別碼（對應 scada_points）",
                oldClrType: typeof(Guid),
                oldType: "uuid");

            migrationBuilder.AlterColumn<int>(
                name: "unit_id",
                table: "scada_modbus_devices",
                type: "integer",
                nullable: false,
                comment: "Modbus Unit ID（站號）",
                oldClrType: typeof(int),
                oldType: "integer");

            migrationBuilder.AlterColumn<string>(
                name: "transport",
                table: "scada_modbus_devices",
                type: "text",
                nullable: false,
                comment: "傳輸方式，與連線相同，用於檢查 Unit ID 範圍",
                oldClrType: typeof(string),
                oldType: "text");

            migrationBuilder.AlterColumn<Guid>(
                name: "connection_id",
                table: "scada_modbus_devices",
                type: "uuid",
                nullable: false,
                comment: "連線識別碼",
                oldClrType: typeof(Guid),
                oldType: "uuid");

            migrationBuilder.AlterColumn<Guid>(
                name: "device_id",
                table: "scada_modbus_devices",
                type: "uuid",
                nullable: false,
                comment: "設備識別碼（對應 scada_devices）",
                oldClrType: typeof(Guid),
                oldType: "uuid");

            migrationBuilder.AlterColumn<string>(
                name: "transport",
                table: "scada_modbus_connections",
                type: "text",
                nullable: false,
                comment: "傳輸方式：tcp 或 rtu",
                oldClrType: typeof(string),
                oldType: "text");

            migrationBuilder.AlterColumn<int>(
                name: "stop_bits",
                table: "scada_modbus_connections",
                type: "integer",
                nullable: true,
                comment: "RTU 停止位元數",
                oldClrType: typeof(int),
                oldType: "integer",
                oldNullable: true);

            migrationBuilder.AlterColumn<string>(
                name: "serial_port",
                table: "scada_modbus_connections",
                type: "text",
                nullable: true,
                comment: "RTU 序列埠名稱，例如 COM3（tcp 時為空）",
                oldClrType: typeof(string),
                oldType: "text",
                oldNullable: true);

            migrationBuilder.AlterColumn<int>(
                name: "port",
                table: "scada_modbus_connections",
                type: "integer",
                nullable: true,
                comment: "TCP 埠號（rtu 時為空）",
                oldClrType: typeof(int),
                oldType: "integer",
                oldNullable: true);

            migrationBuilder.AlterColumn<string>(
                name: "parity",
                table: "scada_modbus_connections",
                type: "text",
                nullable: true,
                comment: "RTU 同位檢查",
                oldClrType: typeof(string),
                oldType: "text",
                oldNullable: true);

            migrationBuilder.AlterColumn<string>(
                name: "host",
                table: "scada_modbus_connections",
                type: "text",
                nullable: true,
                comment: "TCP 主機位址（rtu 時為空）",
                oldClrType: typeof(string),
                oldType: "text",
                oldNullable: true);

            migrationBuilder.AlterColumn<int>(
                name: "data_bits",
                table: "scada_modbus_connections",
                type: "integer",
                nullable: true,
                comment: "RTU 資料位元數",
                oldClrType: typeof(int),
                oldType: "integer",
                oldNullable: true);

            migrationBuilder.AlterColumn<int>(
                name: "baud_rate",
                table: "scada_modbus_connections",
                type: "integer",
                nullable: true,
                comment: "RTU 鮑率",
                oldClrType: typeof(int),
                oldType: "integer",
                oldNullable: true);

            migrationBuilder.AlterColumn<Guid>(
                name: "id",
                table: "scada_modbus_connections",
                type: "uuid",
                nullable: false,
                comment: "連線識別碼",
                oldClrType: typeof(Guid),
                oldType: "uuid");

            migrationBuilder.AlterColumn<int>(
                name: "Revision",
                table: "scada_managed_schedules",
                type: "integer",
                nullable: false,
                comment: "修訂號，儲存時比對以偵測多人同時修改",
                oldClrType: typeof(int),
                oldType: "integer");

            migrationBuilder.AlterColumn<string>(
                name: "Published",
                table: "scada_managed_schedules",
                type: "jsonb",
                nullable: true,
                comment: "已發布、實際執行的內容；未發布為空",
                oldClrType: typeof(string),
                oldType: "jsonb",
                oldNullable: true);

            migrationBuilder.AlterColumn<bool>(
                name: "Enabled",
                table: "scada_managed_schedules",
                type: "boolean",
                nullable: false,
                comment: "是否啟用",
                oldClrType: typeof(bool),
                oldType: "boolean");

            migrationBuilder.AlterColumn<DateTimeOffset>(
                name: "EffectiveAt",
                table: "scada_managed_schedules",
                type: "timestamp with time zone",
                nullable: true,
                comment: "發布內容的生效時間",
                oldClrType: typeof(DateTimeOffset),
                oldType: "timestamp with time zone",
                oldNullable: true);

            migrationBuilder.AlterColumn<string>(
                name: "Draft",
                table: "scada_managed_schedules",
                type: "jsonb",
                nullable: false,
                comment: "編輯中的草稿內容",
                oldClrType: typeof(string),
                oldType: "jsonb");

            migrationBuilder.AlterColumn<Guid>(
                name: "Id",
                table: "scada_managed_schedules",
                type: "uuid",
                nullable: false,
                comment: "排程識別碼",
                oldClrType: typeof(Guid),
                oldType: "uuid");

            migrationBuilder.AlterColumn<int>(
                name: "version",
                table: "scada_graphic_pages",
                type: "integer",
                nullable: false,
                comment: "版本，儲存時比對以偵測多人同時修改",
                oldClrType: typeof(int),
                oldType: "integer");

            migrationBuilder.AlterColumn<string>(
                name: "title",
                table: "scada_graphic_pages",
                type: "character varying(160)",
                maxLength: 160,
                nullable: false,
                comment: "頁面標題",
                oldClrType: typeof(string),
                oldType: "character varying(160)",
                oldMaxLength: 160);

            migrationBuilder.AlterColumn<string>(
                name: "media_type",
                table: "scada_graphic_pages",
                type: "character varying(32)",
                maxLength: 32,
                nullable: false,
                comment: "背景圖檔格式，例如 image/png",
                oldClrType: typeof(string),
                oldType: "character varying(32)",
                oldMaxLength: 32);

            migrationBuilder.AlterColumn<string>(
                name: "layout",
                table: "scada_graphic_pages",
                type: "jsonb",
                nullable: false,
                comment: "版面內容（標記位置等）",
                oldClrType: typeof(string),
                oldType: "jsonb");

            migrationBuilder.AlterColumn<byte[]>(
                name: "background",
                table: "scada_graphic_pages",
                type: "bytea",
                nullable: false,
                comment: "背景圖檔內容",
                oldClrType: typeof(byte[]),
                oldType: "bytea");

            migrationBuilder.AlterColumn<string>(
                name: "slug",
                table: "scada_graphic_pages",
                type: "character varying(64)",
                maxLength: 64,
                nullable: false,
                comment: "頁面代碼，例如 {子系統}-{頁面}",
                oldClrType: typeof(string),
                oldType: "character varying(64)",
                oldMaxLength: 64);

            migrationBuilder.AlterColumn<string>(
                name: "Outcome",
                table: "scada_equipment_schedule_runs",
                type: "text",
                nullable: false,
                comment: "結果：submitted 已送出或失敗原因",
                oldClrType: typeof(string),
                oldType: "text");

            migrationBuilder.AlterColumn<Guid>(
                name: "CommandId",
                table: "scada_equipment_schedule_runs",
                type: "uuid",
                nullable: true,
                comment: "送出的控制指令識別碼",
                oldClrType: typeof(Guid),
                oldType: "uuid",
                oldNullable: true);

            migrationBuilder.AlterColumn<DateTimeOffset>(
                name: "ScheduledAt",
                table: "scada_equipment_schedule_runs",
                type: "timestamp with time zone",
                nullable: false,
                comment: "排定執行的時間",
                oldClrType: typeof(DateTimeOffset),
                oldType: "timestamp with time zone");

            migrationBuilder.AlterColumn<string>(
                name: "ScheduleId",
                table: "scada_equipment_schedule_runs",
                type: "text",
                nullable: false,
                comment: "排程識別碼",
                oldClrType: typeof(string),
                oldType: "text");

            migrationBuilder.AlterColumn<bool>(
                name: "WasTrue",
                table: "scada_equipment_interlock_rules",
                type: "boolean",
                nullable: false,
                comment: "上次判斷時條件是否成立（用於只在成立瞬間觸發）",
                oldClrType: typeof(bool),
                oldType: "boolean");

            migrationBuilder.AlterColumn<int>(
                name: "Revision",
                table: "scada_equipment_interlock_rules",
                type: "integer",
                nullable: false,
                comment: "修訂號，儲存時比對以偵測多人同時修改",
                oldClrType: typeof(int),
                oldType: "integer");

            migrationBuilder.AlterColumn<bool>(
                name: "Enabled",
                table: "scada_equipment_interlock_rules",
                type: "boolean",
                nullable: false,
                comment: "是否啟用",
                oldClrType: typeof(bool),
                oldType: "boolean");

            migrationBuilder.AlterColumn<string>(
                name: "DefinitionJson",
                table: "scada_equipment_interlock_rules",
                type: "jsonb",
                nullable: false,
                comment: "規則內容（條件與動作）",
                oldClrType: typeof(string),
                oldType: "jsonb");

            migrationBuilder.AlterColumn<Guid>(
                name: "Id",
                table: "scada_equipment_interlock_rules",
                type: "uuid",
                nullable: false,
                comment: "規則識別碼",
                oldClrType: typeof(Guid),
                oldType: "uuid");

            migrationBuilder.AlterColumn<double>(
                name: "Value",
                table: "scada_equipment_control_audit",
                type: "double precision",
                nullable: false,
                comment: "要寫入的值",
                oldClrType: typeof(double),
                oldType: "double precision");

            migrationBuilder.AlterColumn<string>(
                name: "Source",
                table: "scada_equipment_control_audit",
                type: "text",
                nullable: false,
                comment: "指令來源：手動、排程或連動",
                oldClrType: typeof(string),
                oldType: "text");

            migrationBuilder.AlterColumn<Guid>(
                name: "PointId",
                table: "scada_equipment_control_audit",
                type: "uuid",
                nullable: false,
                comment: "控制的點位識別碼",
                oldClrType: typeof(Guid),
                oldType: "uuid");

            migrationBuilder.AlterColumn<string>(
                name: "Outcome",
                table: "scada_equipment_control_audit",
                type: "text",
                nullable: false,
                comment: "結果：pending 處理中、成功或失敗原因",
                oldClrType: typeof(string),
                oldType: "text");

            migrationBuilder.AlterColumn<double>(
                name: "ObservedValue",
                table: "scada_equipment_control_audit",
                type: "double precision",
                nullable: true,
                comment: "實際值點位讀到的值",
                oldClrType: typeof(double),
                oldType: "double precision",
                oldNullable: true);

            migrationBuilder.AlterColumn<string>(
                name: "Feedback",
                table: "scada_equipment_control_audit",
                type: "text",
                nullable: true,
                comment: "實際值確認結果",
                oldClrType: typeof(string),
                oldType: "text",
                oldNullable: true);

            migrationBuilder.AlterColumn<DateTimeOffset>(
                name: "ExecutedAt",
                table: "scada_equipment_control_audit",
                type: "timestamp with time zone",
                nullable: true,
                comment: "實際寫入時間；尚未寫入為空",
                oldClrType: typeof(DateTimeOffset),
                oldType: "timestamp with time zone",
                oldNullable: true);

            migrationBuilder.AlterColumn<string>(
                name: "Actor",
                table: "scada_equipment_control_audit",
                type: "text",
                nullable: false,
                comment: "下指令的帳號或系統",
                oldClrType: typeof(string),
                oldType: "text");

            migrationBuilder.AlterColumn<DateTimeOffset>(
                name: "AcceptedAt",
                table: "scada_equipment_control_audit",
                type: "timestamp with time zone",
                nullable: false,
                comment: "受理時間",
                oldClrType: typeof(DateTimeOffset),
                oldType: "timestamp with time zone");

            migrationBuilder.AlterColumn<Guid>(
                name: "Id",
                table: "scada_equipment_control_audit",
                type: "uuid",
                nullable: false,
                comment: "指令識別碼",
                oldClrType: typeof(Guid),
                oldType: "uuid");

            migrationBuilder.AlterColumn<string>(
                name: "protocol",
                table: "scada_devices",
                type: "text",
                nullable: true,
                comment: "通訊協定，例如 modbus、bacnet、simulation",
                oldClrType: typeof(string),
                oldType: "text",
                oldNullable: true);

            migrationBuilder.AlterColumn<string>(
                name: "name",
                table: "scada_devices",
                type: "text",
                nullable: false,
                comment: "設備名稱",
                oldClrType: typeof(string),
                oldType: "text");

            migrationBuilder.AlterColumn<string>(
                name: "category_code",
                table: "scada_devices",
                type: "text",
                nullable: false,
                comment: "設備類別代碼",
                oldClrType: typeof(string),
                oldType: "text");

            migrationBuilder.AlterColumn<Guid>(
                name: "id",
                table: "scada_devices",
                type: "uuid",
                nullable: false,
                defaultValueSql: "gen_random_uuid()",
                comment: "設備識別碼",
                oldClrType: typeof(Guid),
                oldType: "uuid",
                oldDefaultValueSql: "gen_random_uuid()");

            migrationBuilder.AlterColumn<string>(
                name: "name",
                table: "scada_device_categories",
                type: "text",
                nullable: false,
                comment: "類別名稱",
                oldClrType: typeof(string),
                oldType: "text");

            migrationBuilder.AlterColumn<string>(
                name: "code",
                table: "scada_device_categories",
                type: "text",
                nullable: false,
                comment: "類別代碼",
                oldClrType: typeof(string),
                oldType: "text");

            migrationBuilder.AlterColumn<int>(
                name: "StageCount",
                table: "scada_demand_simulation_runs",
                type: "integer",
                nullable: false,
                comment: "卸載段數",
                oldClrType: typeof(int),
                oldType: "integer");

            migrationBuilder.AlterColumn<string>(
                name: "ReplayJson",
                table: "scada_demand_simulation_runs",
                type: "jsonb",
                nullable: false,
                comment: "模擬過程，供重播",
                oldClrType: typeof(string),
                oldType: "jsonb");

            migrationBuilder.AlterColumn<DateTimeOffset>(
                name: "CreatedAt",
                table: "scada_demand_simulation_runs",
                type: "timestamp with time zone",
                nullable: false,
                comment: "執行時間",
                oldClrType: typeof(DateTimeOffset),
                oldType: "timestamp with time zone");

            migrationBuilder.AlterColumn<Guid>(
                name: "Id",
                table: "scada_demand_simulation_runs",
                type: "uuid",
                nullable: false,
                comment: "執行識別碼",
                oldClrType: typeof(Guid),
                oldType: "uuid");

            migrationBuilder.AlterColumn<int>(
                name: "property_id",
                table: "scada_bacnet_points",
                type: "integer",
                nullable: false,
                comment: "BACnet 屬性代碼",
                oldClrType: typeof(int),
                oldType: "integer");

            migrationBuilder.AlterColumn<int>(
                name: "object_type",
                table: "scada_bacnet_points",
                type: "integer",
                nullable: false,
                comment: "BACnet 物件類型代碼",
                oldClrType: typeof(int),
                oldType: "integer");

            migrationBuilder.AlterColumn<int>(
                name: "object_instance",
                table: "scada_bacnet_points",
                type: "integer",
                nullable: false,
                comment: "BACnet 物件編號",
                oldClrType: typeof(int),
                oldType: "integer");

            migrationBuilder.AlterColumn<Guid>(
                name: "point_id",
                table: "scada_bacnet_points",
                type: "uuid",
                nullable: false,
                comment: "點位識別碼（對應 scada_points）",
                oldClrType: typeof(Guid),
                oldType: "uuid");

            migrationBuilder.AlterColumn<int>(
                name: "port",
                table: "scada_bacnet_devices",
                type: "integer",
                nullable: false,
                comment: "UDP 埠號，1–65535",
                oldClrType: typeof(int),
                oldType: "integer");

            migrationBuilder.AlterColumn<IPAddress>(
                name: "address",
                table: "scada_bacnet_devices",
                type: "inet",
                nullable: false,
                comment: "IPv4 位址",
                oldClrType: typeof(IPAddress),
                oldType: "inet");

            migrationBuilder.AlterColumn<Guid>(
                name: "device_id",
                table: "scada_bacnet_devices",
                type: "uuid",
                nullable: false,
                comment: "設備識別碼（對應 scada_devices）",
                oldClrType: typeof(Guid),
                oldType: "uuid");

            migrationBuilder.AlterColumn<string>(
                name: "Target",
                table: "scada_audit_events",
                type: "text",
                nullable: true,
                comment: "操作對象",
                oldClrType: typeof(string),
                oldType: "text",
                oldNullable: true);

            migrationBuilder.AlterColumn<int>(
                name: "StatusCode",
                table: "scada_audit_events",
                type: "integer",
                nullable: false,
                comment: "處理結果的 HTTP 狀態碼",
                oldClrType: typeof(int),
                oldType: "integer");

            migrationBuilder.AlterColumn<string>(
                name: "Operation",
                table: "scada_audit_events",
                type: "text",
                nullable: false,
                comment: "操作名稱",
                oldClrType: typeof(string),
                oldType: "text");

            migrationBuilder.AlterColumn<DateTimeOffset>(
                name: "OccurredAt",
                table: "scada_audit_events",
                type: "timestamp with time zone",
                nullable: false,
                comment: "發生時間",
                oldClrType: typeof(DateTimeOffset),
                oldType: "timestamp with time zone");

            migrationBuilder.AlterColumn<string>(
                name: "Actor",
                table: "scada_audit_events",
                type: "text",
                nullable: false,
                comment: "操作者帳號",
                oldClrType: typeof(string),
                oldType: "text");

            migrationBuilder.AlterColumn<Guid>(
                name: "Id",
                table: "scada_audit_events",
                type: "uuid",
                nullable: false,
                comment: "紀錄識別碼",
                oldClrType: typeof(Guid),
                oldType: "uuid");

            migrationBuilder.AlterColumn<double>(
                name: "active_value",
                table: "scada_alarm_sources",
                type: "double precision",
                nullable: false,
                comment: "點位等於此值時視為警報",
                oldClrType: typeof(double),
                oldType: "double precision");

            migrationBuilder.AlterColumn<Guid>(
                name: "point_id",
                table: "scada_alarm_sources",
                type: "uuid",
                nullable: false,
                comment: "來源點位識別碼",
                oldClrType: typeof(Guid),
                oldType: "uuid");

            migrationBuilder.AlterColumn<Guid>(
                name: "rule_id",
                table: "scada_alarm_sources",
                type: "uuid",
                nullable: false,
                comment: "警報規則識別碼",
                oldClrType: typeof(Guid),
                oldType: "uuid");

            migrationBuilder.AlterColumn<int>(
                name: "priority",
                table: "scada_alarm_rules",
                type: "integer",
                nullable: false,
                comment: "優先級 1–5，1 最高",
                oldClrType: typeof(int),
                oldType: "integer");

            migrationBuilder.AlterColumn<string>(
                name: "page_path",
                table: "scada_alarm_rules",
                type: "character varying(256)",
                maxLength: 256,
                nullable: true,
                comment: "警報跳到的頁面路徑",
                oldClrType: typeof(string),
                oldType: "character varying(256)",
                oldMaxLength: 256,
                oldNullable: true);

            migrationBuilder.AlterColumn<string>(
                name: "name",
                table: "scada_alarm_rules",
                type: "character varying(160)",
                maxLength: 160,
                nullable: false,
                comment: "警報名稱（警報文字）",
                oldClrType: typeof(string),
                oldType: "character varying(160)",
                oldMaxLength: 160);

            migrationBuilder.AlterColumn<string>(
                name: "category",
                table: "scada_alarm_rules",
                type: "character varying(80)",
                maxLength: 80,
                nullable: false,
                comment: "分類（子系統）",
                oldClrType: typeof(string),
                oldType: "character varying(80)",
                oldMaxLength: 80);

            migrationBuilder.AlterColumn<Guid>(
                name: "id",
                table: "scada_alarm_rules",
                type: "uuid",
                nullable: false,
                comment: "規則識別碼",
                oldClrType: typeof(Guid),
                oldType: "uuid");

            migrationBuilder.AlterColumn<Guid[]>(
                name: "triggered_point_ids",
                table: "scada_alarm_events",
                type: "uuid[]",
                nullable: false,
                comment: "觸發此事件的點位識別碼",
                oldClrType: typeof(Guid[]),
                oldType: "uuid[]");

            migrationBuilder.AlterColumn<Guid>(
                name: "rule_id",
                table: "scada_alarm_events",
                type: "uuid",
                nullable: false,
                comment: "警報規則識別碼",
                oldClrType: typeof(Guid),
                oldType: "uuid");

            migrationBuilder.AlterColumn<DateTime>(
                name: "recovered_at",
                table: "scada_alarm_events",
                type: "timestamp with time zone",
                nullable: true,
                comment: "恢復時間；尚未恢復為空",
                oldClrType: typeof(DateTime),
                oldType: "timestamp with time zone",
                oldNullable: true);

            migrationBuilder.AlterColumn<DateTime>(
                name: "raised_at",
                table: "scada_alarm_events",
                type: "timestamp with time zone",
                nullable: false,
                comment: "發生時間",
                oldClrType: typeof(DateTime),
                oldType: "timestamp with time zone");

            migrationBuilder.AlterColumn<bool>(
                name: "incomplete",
                table: "scada_alarm_events",
                type: "boolean",
                nullable: false,
                comment: "資料不完整（來源通訊異常，無法判斷）",
                oldClrType: typeof(bool),
                oldType: "boolean");

            migrationBuilder.AlterColumn<string>(
                name: "acknowledged_by",
                table: "scada_alarm_events",
                type: "character varying(80)",
                maxLength: 80,
                nullable: true,
                comment: "確認者帳號",
                oldClrType: typeof(string),
                oldType: "character varying(80)",
                oldMaxLength: 80,
                oldNullable: true);

            migrationBuilder.AlterColumn<DateTime>(
                name: "acknowledged_at",
                table: "scada_alarm_events",
                type: "timestamp with time zone",
                nullable: true,
                comment: "確認時間；尚未確認為空",
                oldClrType: typeof(DateTime),
                oldType: "timestamp with time zone",
                oldNullable: true);

            migrationBuilder.AlterColumn<Guid>(
                name: "id",
                table: "scada_alarm_events",
                type: "uuid",
                nullable: false,
                comment: "事件識別碼",
                oldClrType: typeof(Guid),
                oldType: "uuid");

            migrationBuilder.AlterColumn<string>(
                name: "role",
                table: "scada_accounts",
                type: "character varying(64)",
                nullable: false,
                comment: "角色代碼",
                oldClrType: typeof(string),
                oldType: "character varying(64)");

            migrationBuilder.AlterColumn<string>(
                name: "password_hash",
                table: "scada_accounts",
                type: "text",
                nullable: false,
                comment: "密碼雜湊值（不存明碼）",
                oldClrType: typeof(string),
                oldType: "text");

            migrationBuilder.AlterColumn<bool>(
                name: "password_change_required",
                table: "scada_accounts",
                type: "boolean",
                nullable: false,
                defaultValue: false,
                comment: "下次登入是否必須變更密碼",
                oldClrType: typeof(bool),
                oldType: "boolean",
                oldDefaultValue: false);

            migrationBuilder.AlterColumn<string>(
                name: "username",
                table: "scada_accounts",
                type: "text",
                nullable: false,
                comment: "帳號名稱",
                oldClrType: typeof(string),
                oldType: "text");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AlterTable(
                name: "scada_roles",
                oldComment: "角色");

            migrationBuilder.AlterTable(
                name: "scada_role_grants",
                oldComment: "角色權限：角色對某資源可執行的動作");

            migrationBuilder.AlterTable(
                name: "scada_reliability_bindings",
                oldComment: "設備妥善率的判斷點位設定");

            migrationBuilder.AlterTable(
                name: "scada_points",
                oldComment: "點位：原始點位（通訊位址）或計算點位（由解碼產生）");

            migrationBuilder.AlterTable(
                name: "scada_point_samples",
                oldComment: "點位取樣歷史");

            migrationBuilder.AlterTable(
                name: "scada_point_decoding",
                oldComment: "點位解碼規則：由原始點位換算出此點位的值");

            migrationBuilder.AlterTable(
                name: "scada_point_bindings",
                oldComment: "點位綁定的位址字串");

            migrationBuilder.AlterTable(
                name: "scada_point_binding_changes",
                oldComment: "點位位址變更紀錄");

            migrationBuilder.AlterTable(
                name: "scada_offline_license",
                oldComment: "離線授權（單列）");

            migrationBuilder.AlterTable(
                name: "scada_modbus_points",
                oldComment: "Modbus 點位位址");

            migrationBuilder.AlterTable(
                name: "scada_modbus_devices",
                oldComment: "Modbus 站號：設備所用的連線與 Unit ID");

            migrationBuilder.AlterTable(
                name: "scada_modbus_connections",
                oldComment: "Modbus 連線：TCP 主機或 RTU 序列埠");

            migrationBuilder.AlterTable(
                name: "scada_managed_schedules",
                oldComment: "排程");

            migrationBuilder.AlterTable(
                name: "scada_graphic_pages",
                oldComment: "圖控頁面");

            migrationBuilder.AlterTable(
                name: "scada_equipment_schedule_runs",
                oldComment: "排程執行紀錄：每個排程時間點一筆，避免重複執行");

            migrationBuilder.AlterTable(
                name: "scada_equipment_interlock_rules",
                oldComment: "連動規則");

            migrationBuilder.AlterTable(
                name: "scada_equipment_control_audit",
                oldComment: "設備控制紀錄：每個受理的控制指令一筆");

            migrationBuilder.AlterTable(
                name: "scada_devices",
                oldComment: "設備（通訊站號或通訊模組）");

            migrationBuilder.AlterTable(
                name: "scada_device_categories",
                oldComment: "設備類別");

            migrationBuilder.AlterTable(
                name: "scada_demand_simulation_runs",
                oldComment: "需量卸載模擬的執行紀錄");

            migrationBuilder.AlterTable(
                name: "scada_bacnet_points",
                oldComment: "BACnet 點位對應的物件與屬性");

            migrationBuilder.AlterTable(
                name: "scada_bacnet_devices",
                oldComment: "BACnet/IP 設備的連線位址");

            migrationBuilder.AlterTable(
                name: "scada_audit_events",
                oldComment: "操作稽核紀錄");

            migrationBuilder.AlterTable(
                name: "scada_alarm_sources",
                oldComment: "警報來源：規則依哪些點位判斷");

            migrationBuilder.AlterTable(
                name: "scada_alarm_rules",
                oldComment: "警報規則");

            migrationBuilder.AlterTable(
                name: "scada_alarm_events",
                oldComment: "警報事件：每次發生一筆");

            migrationBuilder.AlterTable(
                name: "scada_accounts",
                oldComment: "登入帳號");

            migrationBuilder.AlterColumn<string>(
                name: "name",
                table: "scada_roles",
                type: "character varying(160)",
                maxLength: 160,
                nullable: false,
                oldClrType: typeof(string),
                oldType: "character varying(160)",
                oldMaxLength: 160,
                oldComment: "角色名稱");

            migrationBuilder.AlterColumn<bool>(
                name: "is_built_in",
                table: "scada_roles",
                type: "boolean",
                nullable: false,
                oldClrType: typeof(bool),
                oldType: "boolean",
                oldComment: "是否為系統內建角色（不可刪除）");

            migrationBuilder.AlterColumn<string>(
                name: "id",
                table: "scada_roles",
                type: "character varying(64)",
                maxLength: 64,
                nullable: false,
                oldClrType: typeof(string),
                oldType: "character varying(64)",
                oldMaxLength: 64,
                oldComment: "角色代碼");

            migrationBuilder.AlterColumn<string>(
                name: "action",
                table: "scada_role_grants",
                type: "character varying(64)",
                maxLength: 64,
                nullable: false,
                oldClrType: typeof(string),
                oldType: "character varying(64)",
                oldMaxLength: 64,
                oldComment: "允許的動作");

            migrationBuilder.AlterColumn<string>(
                name: "resource_id",
                table: "scada_role_grants",
                type: "character varying(128)",
                maxLength: 128,
                nullable: false,
                oldClrType: typeof(string),
                oldType: "character varying(128)",
                oldMaxLength: 128,
                oldComment: "資源識別碼，例如設備 ID");

            migrationBuilder.AlterColumn<string>(
                name: "resource_type",
                table: "scada_role_grants",
                type: "character varying(64)",
                maxLength: 64,
                nullable: false,
                oldClrType: typeof(string),
                oldType: "character varying(64)",
                oldMaxLength: 64,
                oldComment: "資源類型，例如 manual-control");

            migrationBuilder.AlterColumn<string>(
                name: "role_id",
                table: "scada_role_grants",
                type: "character varying(64)",
                maxLength: 64,
                nullable: false,
                oldClrType: typeof(string),
                oldType: "character varying(64)",
                oldMaxLength: 64,
                oldComment: "角色代碼");

            migrationBuilder.AlterColumn<int>(
                name: "valid_for_seconds",
                table: "scada_reliability_bindings",
                type: "integer",
                nullable: false,
                oldClrType: typeof(int),
                oldType: "integer",
                oldComment: "取樣值的有效秒數，逾時視為未知");

            migrationBuilder.AlterColumn<double>(
                name: "operating_value",
                table: "scada_reliability_bindings",
                type: "double precision",
                nullable: false,
                oldClrType: typeof(double),
                oldType: "double precision",
                oldComment: "點位等於此值時視為運轉");

            migrationBuilder.AlterColumn<Guid>(
                name: "operating_point_id",
                table: "scada_reliability_bindings",
                type: "uuid",
                nullable: false,
                oldClrType: typeof(Guid),
                oldType: "uuid",
                oldComment: "運轉狀態點位識別碼");

            migrationBuilder.AlterColumn<double>(
                name: "fault_value",
                table: "scada_reliability_bindings",
                type: "double precision",
                nullable: false,
                oldClrType: typeof(double),
                oldType: "double precision",
                oldComment: "點位等於此值時視為故障");

            migrationBuilder.AlterColumn<Guid>(
                name: "fault_point_id",
                table: "scada_reliability_bindings",
                type: "uuid",
                nullable: false,
                oldClrType: typeof(Guid),
                oldType: "uuid",
                oldComment: "故障點位識別碼");

            migrationBuilder.AlterColumn<DateTime>(
                name: "effective_at",
                table: "scada_reliability_bindings",
                type: "timestamp with time zone",
                nullable: false,
                oldClrType: typeof(DateTime),
                oldType: "timestamp with time zone",
                oldComment: "設定生效時間");

            migrationBuilder.AlterColumn<Guid>(
                name: "device_id",
                table: "scada_reliability_bindings",
                type: "uuid",
                nullable: false,
                oldClrType: typeof(Guid),
                oldType: "uuid",
                oldComment: "設備識別碼");

            migrationBuilder.AlterColumn<string>(
                name: "name",
                table: "scada_points",
                type: "text",
                nullable: false,
                oldClrType: typeof(string),
                oldType: "text",
                oldComment: "點位名稱");

            migrationBuilder.AlterColumn<bool>(
                name: "is_calculated",
                table: "scada_points",
                type: "boolean",
                nullable: false,
                defaultValue: false,
                oldClrType: typeof(bool),
                oldType: "boolean",
                oldDefaultValue: false,
                oldComment: "是否為計算點位（不計入額度）");

            migrationBuilder.AlterColumn<bool>(
                name: "enabled",
                table: "scada_points",
                type: "boolean",
                nullable: false,
                defaultValue: false,
                oldClrType: typeof(bool),
                oldType: "boolean",
                oldDefaultValue: false,
                oldComment: "是否啟用（啟用才採集並計入額度）");

            migrationBuilder.AlterColumn<Guid>(
                name: "device_id",
                table: "scada_points",
                type: "uuid",
                nullable: false,
                oldClrType: typeof(Guid),
                oldType: "uuid",
                oldComment: "所屬設備識別碼");

            migrationBuilder.AlterColumn<Guid>(
                name: "id",
                table: "scada_points",
                type: "uuid",
                nullable: false,
                defaultValueSql: "gen_random_uuid()",
                oldClrType: typeof(Guid),
                oldType: "uuid",
                oldDefaultValueSql: "gen_random_uuid()",
                oldComment: "點位識別碼");

            migrationBuilder.AlterColumn<double>(
                name: "value",
                table: "scada_point_samples",
                type: "double precision",
                nullable: true,
                oldClrType: typeof(double),
                oldType: "double precision",
                oldNullable: true,
                oldComment: "取樣值；品質不是 good 時為空");

            migrationBuilder.AlterColumn<string>(
                name: "quality",
                table: "scada_point_samples",
                type: "text",
                nullable: false,
                oldClrType: typeof(string),
                oldType: "text",
                oldComment: "資料品質：good 正常、communicationLost 通訊中斷、indeterminate 無法判定");

            migrationBuilder.AlterColumn<DateTime>(
                name: "sampled_at",
                table: "scada_point_samples",
                type: "timestamp with time zone",
                nullable: false,
                oldClrType: typeof(DateTime),
                oldType: "timestamp with time zone",
                oldComment: "取樣時間");

            migrationBuilder.AlterColumn<Guid>(
                name: "point_id",
                table: "scada_point_samples",
                type: "uuid",
                nullable: false,
                oldClrType: typeof(Guid),
                oldType: "uuid",
                oldComment: "點位識別碼");

            migrationBuilder.AlterColumn<int>(
                name: "revision",
                table: "scada_point_decoding",
                type: "integer",
                nullable: false,
                oldClrType: typeof(int),
                oldType: "integer",
                oldComment: "修訂號，儲存時比對以偵測多人同時修改");

            migrationBuilder.AlterColumn<string>(
                name: "definition",
                table: "scada_point_decoding",
                type: "jsonb",
                nullable: false,
                oldClrType: typeof(string),
                oldType: "jsonb",
                oldComment: "解碼規則內容（模式、來源、格式、位元等）");

            migrationBuilder.AlterColumn<Guid>(
                name: "point_id",
                table: "scada_point_decoding",
                type: "uuid",
                nullable: false,
                oldClrType: typeof(Guid),
                oldType: "uuid",
                oldComment: "點位識別碼（解碼後的點位）");

            migrationBuilder.AlterColumn<string>(
                name: "address",
                table: "scada_point_bindings",
                type: "text",
                nullable: false,
                oldClrType: typeof(string),
                oldType: "text",
                oldComment: "位址字串");

            migrationBuilder.AlterColumn<Guid>(
                name: "point_id",
                table: "scada_point_bindings",
                type: "uuid",
                nullable: false,
                oldClrType: typeof(Guid),
                oldType: "uuid",
                oldComment: "點位識別碼");

            migrationBuilder.AlterColumn<string>(
                name: "PreviousAddress",
                table: "scada_point_binding_changes",
                type: "text",
                nullable: false,
                oldClrType: typeof(string),
                oldType: "text",
                oldComment: "變更前位址");

            migrationBuilder.AlterColumn<Guid>(
                name: "PointId",
                table: "scada_point_binding_changes",
                type: "uuid",
                nullable: false,
                oldClrType: typeof(Guid),
                oldType: "uuid",
                oldComment: "點位識別碼");

            migrationBuilder.AlterColumn<DateTimeOffset>(
                name: "ChangedAt",
                table: "scada_point_binding_changes",
                type: "timestamp with time zone",
                nullable: false,
                oldClrType: typeof(DateTimeOffset),
                oldType: "timestamp with time zone",
                oldComment: "變更時間");

            migrationBuilder.AlterColumn<string>(
                name: "Address",
                table: "scada_point_binding_changes",
                type: "text",
                nullable: false,
                oldClrType: typeof(string),
                oldType: "text",
                oldComment: "變更後位址");

            migrationBuilder.AlterColumn<string>(
                name: "Actor",
                table: "scada_point_binding_changes",
                type: "text",
                nullable: false,
                oldClrType: typeof(string),
                oldType: "text",
                oldComment: "變更者帳號");

            migrationBuilder.AlterColumn<Guid>(
                name: "Id",
                table: "scada_point_binding_changes",
                type: "uuid",
                nullable: false,
                oldClrType: typeof(Guid),
                oldType: "uuid",
                oldComment: "紀錄識別碼");

            migrationBuilder.AlterColumn<string>(
                name: "signature",
                table: "scada_offline_license",
                type: "text",
                nullable: false,
                oldClrType: typeof(string),
                oldType: "text",
                oldComment: "授權內容的數位簽章");

            migrationBuilder.AlterColumn<string>(
                name: "payload",
                table: "scada_offline_license",
                type: "text",
                nullable: false,
                oldClrType: typeof(string),
                oldType: "text",
                oldComment: "授權內容");

            migrationBuilder.AlterColumn<bool>(
                name: "singleton",
                table: "scada_offline_license",
                type: "boolean",
                nullable: false,
                defaultValueSql: "true",
                oldClrType: typeof(bool),
                oldType: "boolean",
                oldDefaultValueSql: "true",
                oldComment: "固定為 true，確保只有一列");

            migrationBuilder.AlterColumn<string>(
                name: "area",
                table: "scada_modbus_points",
                type: "text",
                nullable: false,
                oldClrType: typeof(string),
                oldType: "text",
                oldComment: "位址區：coil、discreteInput、inputRegister、holdingRegister");

            migrationBuilder.AlterColumn<int>(
                name: "address",
                table: "scada_modbus_points",
                type: "integer",
                nullable: false,
                oldClrType: typeof(int),
                oldType: "integer",
                oldComment: "位址，0 起算，0–65535");

            migrationBuilder.AlterColumn<Guid>(
                name: "point_id",
                table: "scada_modbus_points",
                type: "uuid",
                nullable: false,
                oldClrType: typeof(Guid),
                oldType: "uuid",
                oldComment: "點位識別碼（對應 scada_points）");

            migrationBuilder.AlterColumn<int>(
                name: "unit_id",
                table: "scada_modbus_devices",
                type: "integer",
                nullable: false,
                oldClrType: typeof(int),
                oldType: "integer",
                oldComment: "Modbus Unit ID（站號）");

            migrationBuilder.AlterColumn<string>(
                name: "transport",
                table: "scada_modbus_devices",
                type: "text",
                nullable: false,
                oldClrType: typeof(string),
                oldType: "text",
                oldComment: "傳輸方式，與連線相同，用於檢查 Unit ID 範圍");

            migrationBuilder.AlterColumn<Guid>(
                name: "connection_id",
                table: "scada_modbus_devices",
                type: "uuid",
                nullable: false,
                oldClrType: typeof(Guid),
                oldType: "uuid",
                oldComment: "連線識別碼");

            migrationBuilder.AlterColumn<Guid>(
                name: "device_id",
                table: "scada_modbus_devices",
                type: "uuid",
                nullable: false,
                oldClrType: typeof(Guid),
                oldType: "uuid",
                oldComment: "設備識別碼（對應 scada_devices）");

            migrationBuilder.AlterColumn<string>(
                name: "transport",
                table: "scada_modbus_connections",
                type: "text",
                nullable: false,
                oldClrType: typeof(string),
                oldType: "text",
                oldComment: "傳輸方式：tcp 或 rtu");

            migrationBuilder.AlterColumn<int>(
                name: "stop_bits",
                table: "scada_modbus_connections",
                type: "integer",
                nullable: true,
                oldClrType: typeof(int),
                oldType: "integer",
                oldNullable: true,
                oldComment: "RTU 停止位元數");

            migrationBuilder.AlterColumn<string>(
                name: "serial_port",
                table: "scada_modbus_connections",
                type: "text",
                nullable: true,
                oldClrType: typeof(string),
                oldType: "text",
                oldNullable: true,
                oldComment: "RTU 序列埠名稱，例如 COM3（tcp 時為空）");

            migrationBuilder.AlterColumn<int>(
                name: "port",
                table: "scada_modbus_connections",
                type: "integer",
                nullable: true,
                oldClrType: typeof(int),
                oldType: "integer",
                oldNullable: true,
                oldComment: "TCP 埠號（rtu 時為空）");

            migrationBuilder.AlterColumn<string>(
                name: "parity",
                table: "scada_modbus_connections",
                type: "text",
                nullable: true,
                oldClrType: typeof(string),
                oldType: "text",
                oldNullable: true,
                oldComment: "RTU 同位檢查");

            migrationBuilder.AlterColumn<string>(
                name: "host",
                table: "scada_modbus_connections",
                type: "text",
                nullable: true,
                oldClrType: typeof(string),
                oldType: "text",
                oldNullable: true,
                oldComment: "TCP 主機位址（rtu 時為空）");

            migrationBuilder.AlterColumn<int>(
                name: "data_bits",
                table: "scada_modbus_connections",
                type: "integer",
                nullable: true,
                oldClrType: typeof(int),
                oldType: "integer",
                oldNullable: true,
                oldComment: "RTU 資料位元數");

            migrationBuilder.AlterColumn<int>(
                name: "baud_rate",
                table: "scada_modbus_connections",
                type: "integer",
                nullable: true,
                oldClrType: typeof(int),
                oldType: "integer",
                oldNullable: true,
                oldComment: "RTU 鮑率");

            migrationBuilder.AlterColumn<Guid>(
                name: "id",
                table: "scada_modbus_connections",
                type: "uuid",
                nullable: false,
                oldClrType: typeof(Guid),
                oldType: "uuid",
                oldComment: "連線識別碼");

            migrationBuilder.AlterColumn<int>(
                name: "Revision",
                table: "scada_managed_schedules",
                type: "integer",
                nullable: false,
                oldClrType: typeof(int),
                oldType: "integer",
                oldComment: "修訂號，儲存時比對以偵測多人同時修改");

            migrationBuilder.AlterColumn<string>(
                name: "Published",
                table: "scada_managed_schedules",
                type: "jsonb",
                nullable: true,
                oldClrType: typeof(string),
                oldType: "jsonb",
                oldNullable: true,
                oldComment: "已發布、實際執行的內容；未發布為空");

            migrationBuilder.AlterColumn<bool>(
                name: "Enabled",
                table: "scada_managed_schedules",
                type: "boolean",
                nullable: false,
                oldClrType: typeof(bool),
                oldType: "boolean",
                oldComment: "是否啟用");

            migrationBuilder.AlterColumn<DateTimeOffset>(
                name: "EffectiveAt",
                table: "scada_managed_schedules",
                type: "timestamp with time zone",
                nullable: true,
                oldClrType: typeof(DateTimeOffset),
                oldType: "timestamp with time zone",
                oldNullable: true,
                oldComment: "發布內容的生效時間");

            migrationBuilder.AlterColumn<string>(
                name: "Draft",
                table: "scada_managed_schedules",
                type: "jsonb",
                nullable: false,
                oldClrType: typeof(string),
                oldType: "jsonb",
                oldComment: "編輯中的草稿內容");

            migrationBuilder.AlterColumn<Guid>(
                name: "Id",
                table: "scada_managed_schedules",
                type: "uuid",
                nullable: false,
                oldClrType: typeof(Guid),
                oldType: "uuid",
                oldComment: "排程識別碼");

            migrationBuilder.AlterColumn<int>(
                name: "version",
                table: "scada_graphic_pages",
                type: "integer",
                nullable: false,
                oldClrType: typeof(int),
                oldType: "integer",
                oldComment: "版本，儲存時比對以偵測多人同時修改");

            migrationBuilder.AlterColumn<string>(
                name: "title",
                table: "scada_graphic_pages",
                type: "character varying(160)",
                maxLength: 160,
                nullable: false,
                oldClrType: typeof(string),
                oldType: "character varying(160)",
                oldMaxLength: 160,
                oldComment: "頁面標題");

            migrationBuilder.AlterColumn<string>(
                name: "media_type",
                table: "scada_graphic_pages",
                type: "character varying(32)",
                maxLength: 32,
                nullable: false,
                oldClrType: typeof(string),
                oldType: "character varying(32)",
                oldMaxLength: 32,
                oldComment: "背景圖檔格式，例如 image/png");

            migrationBuilder.AlterColumn<string>(
                name: "layout",
                table: "scada_graphic_pages",
                type: "jsonb",
                nullable: false,
                oldClrType: typeof(string),
                oldType: "jsonb",
                oldComment: "版面內容（標記位置等）");

            migrationBuilder.AlterColumn<byte[]>(
                name: "background",
                table: "scada_graphic_pages",
                type: "bytea",
                nullable: false,
                oldClrType: typeof(byte[]),
                oldType: "bytea",
                oldComment: "背景圖檔內容");

            migrationBuilder.AlterColumn<string>(
                name: "slug",
                table: "scada_graphic_pages",
                type: "character varying(64)",
                maxLength: 64,
                nullable: false,
                oldClrType: typeof(string),
                oldType: "character varying(64)",
                oldMaxLength: 64,
                oldComment: "頁面代碼，例如 {子系統}-{頁面}");

            migrationBuilder.AlterColumn<string>(
                name: "Outcome",
                table: "scada_equipment_schedule_runs",
                type: "text",
                nullable: false,
                oldClrType: typeof(string),
                oldType: "text",
                oldComment: "結果：submitted 已送出或失敗原因");

            migrationBuilder.AlterColumn<Guid>(
                name: "CommandId",
                table: "scada_equipment_schedule_runs",
                type: "uuid",
                nullable: true,
                oldClrType: typeof(Guid),
                oldType: "uuid",
                oldNullable: true,
                oldComment: "送出的控制指令識別碼");

            migrationBuilder.AlterColumn<DateTimeOffset>(
                name: "ScheduledAt",
                table: "scada_equipment_schedule_runs",
                type: "timestamp with time zone",
                nullable: false,
                oldClrType: typeof(DateTimeOffset),
                oldType: "timestamp with time zone",
                oldComment: "排定執行的時間");

            migrationBuilder.AlterColumn<string>(
                name: "ScheduleId",
                table: "scada_equipment_schedule_runs",
                type: "text",
                nullable: false,
                oldClrType: typeof(string),
                oldType: "text",
                oldComment: "排程識別碼");

            migrationBuilder.AlterColumn<bool>(
                name: "WasTrue",
                table: "scada_equipment_interlock_rules",
                type: "boolean",
                nullable: false,
                oldClrType: typeof(bool),
                oldType: "boolean",
                oldComment: "上次判斷時條件是否成立（用於只在成立瞬間觸發）");

            migrationBuilder.AlterColumn<int>(
                name: "Revision",
                table: "scada_equipment_interlock_rules",
                type: "integer",
                nullable: false,
                oldClrType: typeof(int),
                oldType: "integer",
                oldComment: "修訂號，儲存時比對以偵測多人同時修改");

            migrationBuilder.AlterColumn<bool>(
                name: "Enabled",
                table: "scada_equipment_interlock_rules",
                type: "boolean",
                nullable: false,
                oldClrType: typeof(bool),
                oldType: "boolean",
                oldComment: "是否啟用");

            migrationBuilder.AlterColumn<string>(
                name: "DefinitionJson",
                table: "scada_equipment_interlock_rules",
                type: "jsonb",
                nullable: false,
                oldClrType: typeof(string),
                oldType: "jsonb",
                oldComment: "規則內容（條件與動作）");

            migrationBuilder.AlterColumn<Guid>(
                name: "Id",
                table: "scada_equipment_interlock_rules",
                type: "uuid",
                nullable: false,
                oldClrType: typeof(Guid),
                oldType: "uuid",
                oldComment: "規則識別碼");

            migrationBuilder.AlterColumn<double>(
                name: "Value",
                table: "scada_equipment_control_audit",
                type: "double precision",
                nullable: false,
                oldClrType: typeof(double),
                oldType: "double precision",
                oldComment: "要寫入的值");

            migrationBuilder.AlterColumn<string>(
                name: "Source",
                table: "scada_equipment_control_audit",
                type: "text",
                nullable: false,
                oldClrType: typeof(string),
                oldType: "text",
                oldComment: "指令來源：手動、排程或連動");

            migrationBuilder.AlterColumn<Guid>(
                name: "PointId",
                table: "scada_equipment_control_audit",
                type: "uuid",
                nullable: false,
                oldClrType: typeof(Guid),
                oldType: "uuid",
                oldComment: "控制的點位識別碼");

            migrationBuilder.AlterColumn<string>(
                name: "Outcome",
                table: "scada_equipment_control_audit",
                type: "text",
                nullable: false,
                oldClrType: typeof(string),
                oldType: "text",
                oldComment: "結果：pending 處理中、成功或失敗原因");

            migrationBuilder.AlterColumn<double>(
                name: "ObservedValue",
                table: "scada_equipment_control_audit",
                type: "double precision",
                nullable: true,
                oldClrType: typeof(double),
                oldType: "double precision",
                oldNullable: true,
                oldComment: "實際值點位讀到的值");

            migrationBuilder.AlterColumn<string>(
                name: "Feedback",
                table: "scada_equipment_control_audit",
                type: "text",
                nullable: true,
                oldClrType: typeof(string),
                oldType: "text",
                oldNullable: true,
                oldComment: "實際值確認結果");

            migrationBuilder.AlterColumn<DateTimeOffset>(
                name: "ExecutedAt",
                table: "scada_equipment_control_audit",
                type: "timestamp with time zone",
                nullable: true,
                oldClrType: typeof(DateTimeOffset),
                oldType: "timestamp with time zone",
                oldNullable: true,
                oldComment: "實際寫入時間；尚未寫入為空");

            migrationBuilder.AlterColumn<string>(
                name: "Actor",
                table: "scada_equipment_control_audit",
                type: "text",
                nullable: false,
                oldClrType: typeof(string),
                oldType: "text",
                oldComment: "下指令的帳號或系統");

            migrationBuilder.AlterColumn<DateTimeOffset>(
                name: "AcceptedAt",
                table: "scada_equipment_control_audit",
                type: "timestamp with time zone",
                nullable: false,
                oldClrType: typeof(DateTimeOffset),
                oldType: "timestamp with time zone",
                oldComment: "受理時間");

            migrationBuilder.AlterColumn<Guid>(
                name: "Id",
                table: "scada_equipment_control_audit",
                type: "uuid",
                nullable: false,
                oldClrType: typeof(Guid),
                oldType: "uuid",
                oldComment: "指令識別碼");

            migrationBuilder.AlterColumn<string>(
                name: "protocol",
                table: "scada_devices",
                type: "text",
                nullable: true,
                oldClrType: typeof(string),
                oldType: "text",
                oldNullable: true,
                oldComment: "通訊協定，例如 modbus、bacnet、simulation");

            migrationBuilder.AlterColumn<string>(
                name: "name",
                table: "scada_devices",
                type: "text",
                nullable: false,
                oldClrType: typeof(string),
                oldType: "text",
                oldComment: "設備名稱");

            migrationBuilder.AlterColumn<string>(
                name: "category_code",
                table: "scada_devices",
                type: "text",
                nullable: false,
                oldClrType: typeof(string),
                oldType: "text",
                oldComment: "設備類別代碼");

            migrationBuilder.AlterColumn<Guid>(
                name: "id",
                table: "scada_devices",
                type: "uuid",
                nullable: false,
                defaultValueSql: "gen_random_uuid()",
                oldClrType: typeof(Guid),
                oldType: "uuid",
                oldDefaultValueSql: "gen_random_uuid()",
                oldComment: "設備識別碼");

            migrationBuilder.AlterColumn<string>(
                name: "name",
                table: "scada_device_categories",
                type: "text",
                nullable: false,
                oldClrType: typeof(string),
                oldType: "text",
                oldComment: "類別名稱");

            migrationBuilder.AlterColumn<string>(
                name: "code",
                table: "scada_device_categories",
                type: "text",
                nullable: false,
                oldClrType: typeof(string),
                oldType: "text",
                oldComment: "類別代碼");

            migrationBuilder.AlterColumn<int>(
                name: "StageCount",
                table: "scada_demand_simulation_runs",
                type: "integer",
                nullable: false,
                oldClrType: typeof(int),
                oldType: "integer",
                oldComment: "卸載段數");

            migrationBuilder.AlterColumn<string>(
                name: "ReplayJson",
                table: "scada_demand_simulation_runs",
                type: "jsonb",
                nullable: false,
                oldClrType: typeof(string),
                oldType: "jsonb",
                oldComment: "模擬過程，供重播");

            migrationBuilder.AlterColumn<DateTimeOffset>(
                name: "CreatedAt",
                table: "scada_demand_simulation_runs",
                type: "timestamp with time zone",
                nullable: false,
                oldClrType: typeof(DateTimeOffset),
                oldType: "timestamp with time zone",
                oldComment: "執行時間");

            migrationBuilder.AlterColumn<Guid>(
                name: "Id",
                table: "scada_demand_simulation_runs",
                type: "uuid",
                nullable: false,
                oldClrType: typeof(Guid),
                oldType: "uuid",
                oldComment: "執行識別碼");

            migrationBuilder.AlterColumn<int>(
                name: "property_id",
                table: "scada_bacnet_points",
                type: "integer",
                nullable: false,
                oldClrType: typeof(int),
                oldType: "integer",
                oldComment: "BACnet 屬性代碼");

            migrationBuilder.AlterColumn<int>(
                name: "object_type",
                table: "scada_bacnet_points",
                type: "integer",
                nullable: false,
                oldClrType: typeof(int),
                oldType: "integer",
                oldComment: "BACnet 物件類型代碼");

            migrationBuilder.AlterColumn<int>(
                name: "object_instance",
                table: "scada_bacnet_points",
                type: "integer",
                nullable: false,
                oldClrType: typeof(int),
                oldType: "integer",
                oldComment: "BACnet 物件編號");

            migrationBuilder.AlterColumn<Guid>(
                name: "point_id",
                table: "scada_bacnet_points",
                type: "uuid",
                nullable: false,
                oldClrType: typeof(Guid),
                oldType: "uuid",
                oldComment: "點位識別碼（對應 scada_points）");

            migrationBuilder.AlterColumn<int>(
                name: "port",
                table: "scada_bacnet_devices",
                type: "integer",
                nullable: false,
                oldClrType: typeof(int),
                oldType: "integer",
                oldComment: "UDP 埠號，1–65535");

            migrationBuilder.AlterColumn<IPAddress>(
                name: "address",
                table: "scada_bacnet_devices",
                type: "inet",
                nullable: false,
                oldClrType: typeof(IPAddress),
                oldType: "inet",
                oldComment: "IPv4 位址");

            migrationBuilder.AlterColumn<Guid>(
                name: "device_id",
                table: "scada_bacnet_devices",
                type: "uuid",
                nullable: false,
                oldClrType: typeof(Guid),
                oldType: "uuid",
                oldComment: "設備識別碼（對應 scada_devices）");

            migrationBuilder.AlterColumn<string>(
                name: "Target",
                table: "scada_audit_events",
                type: "text",
                nullable: true,
                oldClrType: typeof(string),
                oldType: "text",
                oldNullable: true,
                oldComment: "操作對象");

            migrationBuilder.AlterColumn<int>(
                name: "StatusCode",
                table: "scada_audit_events",
                type: "integer",
                nullable: false,
                oldClrType: typeof(int),
                oldType: "integer",
                oldComment: "處理結果的 HTTP 狀態碼");

            migrationBuilder.AlterColumn<string>(
                name: "Operation",
                table: "scada_audit_events",
                type: "text",
                nullable: false,
                oldClrType: typeof(string),
                oldType: "text",
                oldComment: "操作名稱");

            migrationBuilder.AlterColumn<DateTimeOffset>(
                name: "OccurredAt",
                table: "scada_audit_events",
                type: "timestamp with time zone",
                nullable: false,
                oldClrType: typeof(DateTimeOffset),
                oldType: "timestamp with time zone",
                oldComment: "發生時間");

            migrationBuilder.AlterColumn<string>(
                name: "Actor",
                table: "scada_audit_events",
                type: "text",
                nullable: false,
                oldClrType: typeof(string),
                oldType: "text",
                oldComment: "操作者帳號");

            migrationBuilder.AlterColumn<Guid>(
                name: "Id",
                table: "scada_audit_events",
                type: "uuid",
                nullable: false,
                oldClrType: typeof(Guid),
                oldType: "uuid",
                oldComment: "紀錄識別碼");

            migrationBuilder.AlterColumn<double>(
                name: "active_value",
                table: "scada_alarm_sources",
                type: "double precision",
                nullable: false,
                oldClrType: typeof(double),
                oldType: "double precision",
                oldComment: "點位等於此值時視為警報");

            migrationBuilder.AlterColumn<Guid>(
                name: "point_id",
                table: "scada_alarm_sources",
                type: "uuid",
                nullable: false,
                oldClrType: typeof(Guid),
                oldType: "uuid",
                oldComment: "來源點位識別碼");

            migrationBuilder.AlterColumn<Guid>(
                name: "rule_id",
                table: "scada_alarm_sources",
                type: "uuid",
                nullable: false,
                oldClrType: typeof(Guid),
                oldType: "uuid",
                oldComment: "警報規則識別碼");

            migrationBuilder.AlterColumn<int>(
                name: "priority",
                table: "scada_alarm_rules",
                type: "integer",
                nullable: false,
                oldClrType: typeof(int),
                oldType: "integer",
                oldComment: "優先級 1–5，1 最高");

            migrationBuilder.AlterColumn<string>(
                name: "page_path",
                table: "scada_alarm_rules",
                type: "character varying(256)",
                maxLength: 256,
                nullable: true,
                oldClrType: typeof(string),
                oldType: "character varying(256)",
                oldMaxLength: 256,
                oldNullable: true,
                oldComment: "警報跳到的頁面路徑");

            migrationBuilder.AlterColumn<string>(
                name: "name",
                table: "scada_alarm_rules",
                type: "character varying(160)",
                maxLength: 160,
                nullable: false,
                oldClrType: typeof(string),
                oldType: "character varying(160)",
                oldMaxLength: 160,
                oldComment: "警報名稱（警報文字）");

            migrationBuilder.AlterColumn<string>(
                name: "category",
                table: "scada_alarm_rules",
                type: "character varying(80)",
                maxLength: 80,
                nullable: false,
                oldClrType: typeof(string),
                oldType: "character varying(80)",
                oldMaxLength: 80,
                oldComment: "分類（子系統）");

            migrationBuilder.AlterColumn<Guid>(
                name: "id",
                table: "scada_alarm_rules",
                type: "uuid",
                nullable: false,
                oldClrType: typeof(Guid),
                oldType: "uuid",
                oldComment: "規則識別碼");

            migrationBuilder.AlterColumn<Guid[]>(
                name: "triggered_point_ids",
                table: "scada_alarm_events",
                type: "uuid[]",
                nullable: false,
                oldClrType: typeof(Guid[]),
                oldType: "uuid[]",
                oldComment: "觸發此事件的點位識別碼");

            migrationBuilder.AlterColumn<Guid>(
                name: "rule_id",
                table: "scada_alarm_events",
                type: "uuid",
                nullable: false,
                oldClrType: typeof(Guid),
                oldType: "uuid",
                oldComment: "警報規則識別碼");

            migrationBuilder.AlterColumn<DateTime>(
                name: "recovered_at",
                table: "scada_alarm_events",
                type: "timestamp with time zone",
                nullable: true,
                oldClrType: typeof(DateTime),
                oldType: "timestamp with time zone",
                oldNullable: true,
                oldComment: "恢復時間；尚未恢復為空");

            migrationBuilder.AlterColumn<DateTime>(
                name: "raised_at",
                table: "scada_alarm_events",
                type: "timestamp with time zone",
                nullable: false,
                oldClrType: typeof(DateTime),
                oldType: "timestamp with time zone",
                oldComment: "發生時間");

            migrationBuilder.AlterColumn<bool>(
                name: "incomplete",
                table: "scada_alarm_events",
                type: "boolean",
                nullable: false,
                oldClrType: typeof(bool),
                oldType: "boolean",
                oldComment: "資料不完整（來源通訊異常，無法判斷）");

            migrationBuilder.AlterColumn<string>(
                name: "acknowledged_by",
                table: "scada_alarm_events",
                type: "character varying(80)",
                maxLength: 80,
                nullable: true,
                oldClrType: typeof(string),
                oldType: "character varying(80)",
                oldMaxLength: 80,
                oldNullable: true,
                oldComment: "確認者帳號");

            migrationBuilder.AlterColumn<DateTime>(
                name: "acknowledged_at",
                table: "scada_alarm_events",
                type: "timestamp with time zone",
                nullable: true,
                oldClrType: typeof(DateTime),
                oldType: "timestamp with time zone",
                oldNullable: true,
                oldComment: "確認時間；尚未確認為空");

            migrationBuilder.AlterColumn<Guid>(
                name: "id",
                table: "scada_alarm_events",
                type: "uuid",
                nullable: false,
                oldClrType: typeof(Guid),
                oldType: "uuid",
                oldComment: "事件識別碼");

            migrationBuilder.AlterColumn<string>(
                name: "role",
                table: "scada_accounts",
                type: "character varying(64)",
                nullable: false,
                oldClrType: typeof(string),
                oldType: "character varying(64)",
                oldComment: "角色代碼");

            migrationBuilder.AlterColumn<string>(
                name: "password_hash",
                table: "scada_accounts",
                type: "text",
                nullable: false,
                oldClrType: typeof(string),
                oldType: "text",
                oldComment: "密碼雜湊值（不存明碼）");

            migrationBuilder.AlterColumn<bool>(
                name: "password_change_required",
                table: "scada_accounts",
                type: "boolean",
                nullable: false,
                defaultValue: false,
                oldClrType: typeof(bool),
                oldType: "boolean",
                oldDefaultValue: false,
                oldComment: "下次登入是否必須變更密碼");

            migrationBuilder.AlterColumn<string>(
                name: "username",
                table: "scada_accounts",
                type: "text",
                nullable: false,
                oldClrType: typeof(string),
                oldType: "text",
                oldComment: "帳號名稱");
        }
    }
}

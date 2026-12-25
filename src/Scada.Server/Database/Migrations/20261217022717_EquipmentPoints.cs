using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Scada.Server.Database.Migrations
{
    /// <inheritdoc />
    public partial class EquipmentPoints : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AlterColumn<double>(
                name: "active_value",
                table: "scada_alarm_sources",
                type: "double precision",
                nullable: false,
                comment: "條件為 equals 時，點位等於此值視為警報",
                oldClrType: typeof(double),
                oldType: "double precision",
                oldComment: "點位等於此值時視為警報");

            migrationBuilder.AddColumn<string>(
                name: "condition",
                table: "scada_alarm_sources",
                type: "character varying(8)",
                maxLength: 8,
                nullable: false,
                defaultValue: "equals",
                comment: "判斷條件：equals 等於、above 高於門檻、below 低於門檻");

            migrationBuilder.AddColumn<bool>(
                name: "has_arming",
                table: "scada_alarm_sources",
                type: "boolean",
                nullable: false,
                defaultValue: false,
                comment: "來源點位具備警報開關；開關關閉時不觸發");

            migrationBuilder.AddColumn<double>(
                name: "threshold",
                table: "scada_alarm_sources",
                type: "double precision",
                nullable: true,
                comment: "門檻值；above／below 必填，equals 必須為空");

            migrationBuilder.AddColumn<long>(
                name: "origin_code",
                table: "scada_alarm_rules",
                type: "bigint",
                nullable: true,
                comment: "多狀態點位產生時對應的代碼；單一條件為空");

            migrationBuilder.AddColumn<Guid>(
                name: "origin_point_id",
                table: "scada_alarm_rules",
                type: "uuid",
                nullable: true,
                comment: "由點位警報自動產生時的來源點位；手動與群組規則為空");

            migrationBuilder.CreateTable(
                name: "scada_equipment",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false, comment: "設備識別碼"),
                    name = table.Column<string>(type: "character varying(160)", maxLength: 160, nullable: false, comment: "設備名稱，同子系統同頁面內忽略大小寫不可重複"),
                    subsystem_id = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: false, comment: "所屬子系統代碼"),
                    page_id = table.Column<Guid>(type: "uuid", nullable: false, comment: "所在頁面識別碼：警報文字與預設跳圖使用"),
                    icon = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: true, comment: "圖控標記的設備圖示；空值依子系統預設"),
                    run_point_id = table.Column<Guid>(type: "uuid", nullable: true, comment: "運轉狀態點位：設備圖示依此顯示運轉或停止；須為同設備的點位"),
                    show_beside_plan = table.Column<bool>(type: "boolean", nullable: false, defaultValue: false, comment: "卡片固定顯示在監控頁平面圖旁"),
                    fire_panel = table.Column<bool>(type: "boolean", nullable: false, defaultValue: false, comment: "消防：此設備為受信總機"),
                    revision = table.Column<int>(type: "integer", nullable: false, comment: "修訂號，整批發布時比對以偵測多人同時修改")
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_equipment", x => x.id);
                    table.CheckConstraint("ck_equipment_name", "length(trim(name)) > 0");
                    table.ForeignKey(
                        name: "fk_equipment_subsystem_page",
                        columns: x => new { x.subsystem_id, x.page_id },
                        principalTable: "site_subsystem_pages",
                        principalColumns: new[] { "subsystem_id", "page_id" },
                        onDelete: ReferentialAction.Restrict);
                },
                comment: "實體設備（例如 AHU、冰水主機），由多個設備點位組成");

            migrationBuilder.CreateTable(
                name: "scada_equipment_points",
                columns: table => new
                {
                    point_id = table.Column<Guid>(type: "uuid", nullable: false, comment: "點位識別碼（對應 scada_points）"),
                    equipment_id = table.Column<Guid>(type: "uuid", nullable: false, comment: "所屬設備識別碼"),
                    display_order = table.Column<int>(type: "integer", nullable: false, comment: "在設備內的顯示順序，0 起算，同設備不可重複"),
                    icon = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: true, comment: "卡片圖示磚的圖示；空值依解碼方式預設"),
                    off_text = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false, comment: "值為 0（關）時顯示的文字，例如停止"),
                    on_text = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false, comment: "值為 1（開）時顯示的文字，例如運轉"),
                    unit = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: false, comment: "數值單位，例如 °C、kW"),
                    writable = table.Column<bool>(type: "boolean", nullable: false, defaultValue: false, comment: "可控制（寫入）"),
                    pulse = table.Column<bool>(type: "boolean", nullable: false, defaultValue: false, comment: "按鈕式控制：只送出開（1）；僅可控制時可設定"),
                    feedback_point_id = table.Column<Guid>(type: "uuid", nullable: true, comment: "實際值點位：控制後依此確認設備是否動作；須為同設備的其他點位"),
                    feedback_timeout_ms = table.Column<int>(type: "integer", nullable: true, comment: "等待實際值的逾時毫秒數，100–60000；空值用系統預設"),
                    code_radix = table.Column<short>(type: "smallint", nullable: false, defaultValue: (short)10, comment: "代碼輸入與顯示的進位：10 或 16；保存的代碼一律十進位"),
                    history_period_sec = table.Column<int>(type: "integer", nullable: true, comment: "歷史固定儲存週期（秒）；空值沿用案場預設"),
                    history_change_by = table.Column<double>(type: "double precision", nullable: true, comment: "數值變化超過此值就立即儲存；空值沿用案場預設")
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_equipment_points", x => x.point_id);
                    table.UniqueConstraint("ux_equipment_points_equipment_point", x => new { x.equipment_id, x.point_id });
                    table.CheckConstraint("ck_equipment_points_code_radix", "code_radix IN (10, 16)");
                    table.CheckConstraint("ck_equipment_points_display_order", "display_order >= 0");
                    table.CheckConstraint("ck_equipment_points_feedback", "(writable OR (feedback_point_id IS NULL AND feedback_timeout_ms IS NULL)) AND feedback_point_id <> point_id");
                    table.CheckConstraint("ck_equipment_points_feedback_timeout", "feedback_timeout_ms BETWEEN 100 AND 60000");
                    table.CheckConstraint("ck_equipment_points_history", "history_period_sec > 0 AND history_change_by > 0");
                    table.CheckConstraint("ck_equipment_points_pulse", "NOT pulse OR writable");
                    table.ForeignKey(
                        name: "fk_equipment_points_equipment",
                        column: x => x.equipment_id,
                        principalTable: "scada_equipment",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "fk_equipment_points_feedback",
                        columns: x => new { x.equipment_id, x.feedback_point_id },
                        principalTable: "scada_equipment_points",
                        principalColumns: new[] { "equipment_id", "point_id" });
                    table.ForeignKey(
                        name: "fk_equipment_points_point",
                        column: x => x.point_id,
                        principalTable: "scada_points",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                },
                comment: "設備點位的顯示、控制與歷史設定；點位本身是 scada_points 的計算點位");

            migrationBuilder.CreateTable(
                name: "scada_equipment_card_cells",
                columns: table => new
                {
                    equipment_id = table.Column<Guid>(type: "uuid", nullable: false, comment: "設備識別碼"),
                    row_index = table.Column<int>(type: "integer", nullable: false, comment: "列，由上到下，0 起算"),
                    column_index = table.Column<int>(type: "integer", nullable: false, comment: "欄，由左到右，0 起算"),
                    point_id = table.Column<Guid>(type: "uuid", nullable: false, comment: "此格顯示的設備點位；須為同設備的點位")
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_equipment_card_cells", x => new { x.equipment_id, x.row_index, x.column_index });
                    table.CheckConstraint("ck_equipment_card_cells_index", "row_index >= 0 AND column_index >= 0");
                    table.ForeignKey(
                        name: "fk_equipment_card_cells_point",
                        columns: x => new { x.equipment_id, x.point_id },
                        principalTable: "scada_equipment_points",
                        principalColumns: new[] { "equipment_id", "point_id" },
                        onDelete: ReferentialAction.Cascade);
                },
                comment: "設備卡片上點位區塊的排列；沒有資料時為預設排列");

            migrationBuilder.CreateTable(
                name: "scada_point_alarms",
                columns: table => new
                {
                    point_id = table.Column<Guid>(type: "uuid", nullable: false, comment: "設備點位識別碼"),
                    enabled = table.Column<bool>(type: "boolean", nullable: false, comment: "是否啟用警報"),
                    condition = table.Column<string>(type: "character varying(8)", maxLength: 8, nullable: false, comment: "警報條件：on 為開、off 為關、above 高於門檻、below 低於門檻、code 依各代碼的等級"),
                    threshold = table.Column<decimal>(type: "numeric", nullable: true, comment: "門檻值；above／below 必填，其他條件必須為空"),
                    text = table.Column<string>(type: "character varying(160)", maxLength: 160, nullable: false, comment: "警報文字"),
                    level = table.Column<short>(type: "smallint", nullable: false, comment: "警報等級：1 重大、3 一般、5 提示"),
                    arming_switch = table.Column<bool>(type: "boolean", nullable: false, defaultValue: false, comment: "具備警報開關：關閉時照常回報狀態但不產生警報")
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_point_alarms", x => x.point_id);
                    table.CheckConstraint("ck_point_alarms_condition", "condition IN ('on', 'off', 'above', 'below', 'code')");
                    table.CheckConstraint("ck_point_alarms_level", "level IN (1, 3, 5)");
                    table.CheckConstraint("ck_point_alarms_threshold", "(condition IN ('above', 'below')) = (threshold IS NOT NULL)");
                    table.ForeignKey(
                        name: "fk_point_alarms_point",
                        column: x => x.point_id,
                        principalTable: "scada_equipment_points",
                        principalColumn: "point_id",
                        onDelete: ReferentialAction.Cascade);
                },
                comment: "點位警報設定；發布時產生對應的警報規則");

            migrationBuilder.CreateTable(
                name: "scada_point_states",
                columns: table => new
                {
                    point_id = table.Column<Guid>(type: "uuid", nullable: false, comment: "設備點位識別碼"),
                    code = table.Column<long>(type: "bigint", nullable: false, comment: "代碼（十進位）"),
                    text = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false, comment: "此代碼顯示的文字"),
                    level = table.Column<short>(type: "smallint", nullable: true, comment: "警報等級：1 重大、3 一般、5 提示；空值不產生警報"),
                    icon = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: true, comment: "此代碼在卡片與標記上的圖示；空值沿用點位圖示"),
                    icon_state = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: true, comment: "圖示外觀，例如 running、stopped；空值依開關判斷"),
                    is_on = table.Column<bool>(type: "boolean", nullable: false, defaultValue: false, comment: "只有兩個代碼時，此代碼代表開（運轉）；每個點位最多一個")
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_point_states", x => new { x.point_id, x.code });
                    table.CheckConstraint("ck_point_states_level", "level IN (1, 3, 5)");
                    table.CheckConstraint("ck_point_states_text", "length(trim(text)) > 0");
                    table.ForeignKey(
                        name: "fk_point_states_point",
                        column: x => x.point_id,
                        principalTable: "scada_equipment_points",
                        principalColumn: "point_id",
                        onDelete: ReferentialAction.Cascade);
                },
                comment: "多狀態點位的代碼對照（代碼對照、位元欄位、多位元組合共用）");

            migrationBuilder.CreateTable(
                name: "scada_point_arming",
                columns: table => new
                {
                    point_id = table.Column<Guid>(type: "uuid", nullable: false, comment: "設備點位識別碼"),
                    armed = table.Column<bool>(type: "boolean", nullable: false, defaultValue: true, comment: "開關是否開啟"),
                    source = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false, comment: "最後變更來源：manual 手動、schedule 排程、interlock 連動"),
                    updated_by = table.Column<string>(type: "character varying(80)", maxLength: 80, nullable: true, comment: "最後變更者帳號；排程與連動為空"),
                    updated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false, comment: "最後變更時間")
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_point_arming", x => x.point_id);
                    table.CheckConstraint("ck_point_arming_source", "source IN ('manual', 'schedule', 'interlock')");
                    table.ForeignKey(
                        name: "fk_point_arming_alarm",
                        column: x => x.point_id,
                        principalTable: "scada_point_alarms",
                        principalColumn: "point_id",
                        onDelete: ReferentialAction.Cascade);
                },
                comment: "點位警報開關的目前狀態；沒有資料時視為開啟");

            migrationBuilder.AddCheckConstraint(
                name: "ck_alarm_sources_condition",
                table: "scada_alarm_sources",
                sql: "condition IN ('equals', 'above', 'below')");

            migrationBuilder.AddCheckConstraint(
                name: "ck_alarm_sources_threshold",
                table: "scada_alarm_sources",
                sql: "(condition IN ('above', 'below')) = (threshold IS NOT NULL)");

            migrationBuilder.CreateIndex(
                name: "ux_alarm_rules_origin",
                table: "scada_alarm_rules",
                columns: new[] { "origin_point_id", "origin_code" },
                unique: true,
                filter: "origin_point_id IS NOT NULL")
                .Annotation("Npgsql:NullsDistinct", false);

            migrationBuilder.AddCheckConstraint(
                name: "ck_alarm_rules_origin",
                table: "scada_alarm_rules",
                sql: "origin_code IS NULL OR origin_point_id IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "ix_equipment_subsystem_page",
                table: "scada_equipment",
                columns: new[] { "subsystem_id", "page_id" });

            migrationBuilder.CreateIndex(
                name: "ux_equipment_card_cells_point",
                table: "scada_equipment_card_cells",
                columns: new[] { "equipment_id", "point_id" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "ux_equipment_points_display_order",
                table: "scada_equipment_points",
                columns: new[] { "equipment_id", "display_order" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "ux_point_states_on",
                table: "scada_point_states",
                column: "point_id",
                unique: true,
                filter: "is_on");

            migrationBuilder.AddForeignKey(
                name: "fk_alarm_rules_origin_point",
                table: "scada_alarm_rules",
                column: "origin_point_id",
                principalTable: "scada_points",
                principalColumn: "id",
                onDelete: ReferentialAction.Cascade);

            migrationBuilder.AddForeignKey(
                name: "fk_equipment_run_point",
                table: "scada_equipment",
                columns: new[] { "id", "run_point_id" },
                principalTable: "scada_equipment_points",
                principalColumns: new[] { "equipment_id", "point_id" });

            // EF Core 無法描述的約束：
            // 1. 刪除點位時只清空運轉點位、實際值點位欄位（保留 equipment_id），需 PostgreSQL 15 以上的 SET NULL (欄位)
            // 2. 設備名稱在同子系統同頁面內忽略大小寫唯一（運算式索引）
            migrationBuilder.Sql("""
                ALTER TABLE scada_equipment DROP CONSTRAINT fk_equipment_run_point,
                    ADD CONSTRAINT fk_equipment_run_point FOREIGN KEY (id, run_point_id)
                    REFERENCES scada_equipment_points (equipment_id, point_id) ON DELETE SET NULL (run_point_id);
                ALTER TABLE scada_equipment_points DROP CONSTRAINT fk_equipment_points_feedback,
                    ADD CONSTRAINT fk_equipment_points_feedback FOREIGN KEY (equipment_id, feedback_point_id)
                    REFERENCES scada_equipment_points (equipment_id, point_id) ON DELETE SET NULL (feedback_point_id);
                CREATE UNIQUE INDEX ux_equipment_name ON scada_equipment (subsystem_id, page_id, lower(name));
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "fk_alarm_rules_origin_point",
                table: "scada_alarm_rules");

            migrationBuilder.DropForeignKey(
                name: "fk_equipment_run_point",
                table: "scada_equipment");

            migrationBuilder.DropTable(
                name: "scada_equipment_card_cells");

            migrationBuilder.DropTable(
                name: "scada_point_arming");

            migrationBuilder.DropTable(
                name: "scada_point_states");

            migrationBuilder.DropTable(
                name: "scada_point_alarms");

            migrationBuilder.DropTable(
                name: "scada_equipment_points");

            migrationBuilder.DropTable(
                name: "scada_equipment");

            migrationBuilder.DropCheckConstraint(
                name: "ck_alarm_sources_condition",
                table: "scada_alarm_sources");

            migrationBuilder.DropCheckConstraint(
                name: "ck_alarm_sources_threshold",
                table: "scada_alarm_sources");

            migrationBuilder.DropIndex(
                name: "ux_alarm_rules_origin",
                table: "scada_alarm_rules");

            migrationBuilder.DropCheckConstraint(
                name: "ck_alarm_rules_origin",
                table: "scada_alarm_rules");

            migrationBuilder.DropColumn(
                name: "condition",
                table: "scada_alarm_sources");

            migrationBuilder.DropColumn(
                name: "has_arming",
                table: "scada_alarm_sources");

            migrationBuilder.DropColumn(
                name: "threshold",
                table: "scada_alarm_sources");

            migrationBuilder.DropColumn(
                name: "origin_code",
                table: "scada_alarm_rules");

            migrationBuilder.DropColumn(
                name: "origin_point_id",
                table: "scada_alarm_rules");

            migrationBuilder.AlterColumn<double>(
                name: "active_value",
                table: "scada_alarm_sources",
                type: "double precision",
                nullable: false,
                comment: "點位等於此值時視為警報",
                oldClrType: typeof(double),
                oldType: "double precision",
                oldComment: "條件為 equals 時，點位等於此值視為警報");
        }
    }
}

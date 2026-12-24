using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Scada.Server.Database.Migrations
{
    /// <inheritdoc />
    public partial class VirtualButtonsAndControlGroups : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_equipment_schedule_runs_kind",
                table: "scada_equipment_schedule_runs");

            migrationBuilder.DropCheckConstraint(
                name: "ck_equipment_control_audit_target_kind",
                table: "scada_equipment_control_audit");

            migrationBuilder.AlterColumn<string>(
                name: "Outcome",
                table: "scada_equipment_schedule_runs",
                type: "text",
                nullable: false,
                comment: "結果：submitted 已送出，或未執行、失敗原因",
                oldClrType: typeof(string),
                oldType: "text",
                oldComment: "結果：submitted 已送出或失敗原因");

            migrationBuilder.AlterColumn<string>(
                name: "Kind",
                table: "scada_equipment_schedule_runs",
                type: "character varying(8)",
                maxLength: 8,
                nullable: false,
                comment: "對象種類：control 控制、arming 警報開關、button 虛擬按鍵、group 控制群組",
                oldClrType: typeof(string),
                oldType: "character varying(8)",
                oldMaxLength: 8,
                oldComment: "對象種類：control 控制、arming 警報開關");

            migrationBuilder.AlterColumn<Guid>(
                name: "PointId",
                table: "scada_equipment_schedule_runs",
                type: "uuid",
                nullable: false,
                comment: "對象識別碼（點位、虛擬按鍵或控制群組）；對象移除後保留，同一時間點仍不重複執行",
                oldClrType: typeof(Guid),
                oldType: "uuid",
                oldComment: "對象點位識別碼；點位移除後保留，同一時間點仍不重複執行");

            migrationBuilder.AlterColumn<string>(
                name: "TargetKind",
                table: "scada_equipment_control_audit",
                type: "character varying(16)",
                maxLength: 16,
                nullable: false,
                defaultValue: "control",
                comment: "對象種類：control 設備控制、arming 點位警報開關、rule 連動規則紀錄、button 按下虛擬按鍵、group 套用控制群組",
                oldClrType: typeof(string),
                oldType: "character varying(16)",
                oldMaxLength: 16,
                oldDefaultValue: "control",
                oldComment: "對象種類：control 設備控制、arming 點位警報開關、rule 連動規則紀錄");

            migrationBuilder.AlterColumn<string>(
                name: "Reason",
                table: "scada_equipment_control_audit",
                type: "character varying(32)",
                maxLength: 32,
                nullable: true,
                comment: "未執行或失敗原因：holiday 假日例外、invalidTarget 對象或值無效、forbidden 權限不足、superseded 被同時的指令覆蓋、writeFailed 寫入失敗、timedOut 回饋逾時、missed 停機錯過、inputUnavailable 輸入資料不可用、oscillation 震盪暫停、outOfRange 超出設定範圍、paused 連動全部暫停、noRules 沒有連動使用",
                oldClrType: typeof(string),
                oldType: "character varying(32)",
                oldMaxLength: 32,
                oldNullable: true,
                oldComment: "未執行或失敗原因：holiday 假日例外、invalidTarget 對象或值無效、forbidden 權限不足、superseded 被同時的指令覆蓋、writeFailed 寫入失敗、timedOut 回饋逾時、missed 停機錯過、inputUnavailable 輸入資料不可用、oscillation 震盪暫停、outOfRange 超出設定範圍");

            migrationBuilder.CreateTable(
                name: "scada_control_groups",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false, comment: "群組識別碼"),
                    revision = table.Column<int>(type: "integer", nullable: false, comment: "修訂號，儲存時比對以偵測多人同時修改"),
                    name = table.Column<string>(type: "character varying(40)", maxLength: 40, nullable: false, comment: "群組名稱；不可重複")
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_control_groups", x => x.id);
                },
                comment: "控制群組：連動與排程可一次套用的多台設備與各自的值");

            migrationBuilder.CreateTable(
                name: "scada_virtual_buttons",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false, comment: "按鍵識別碼"),
                    revision = table.Column<int>(type: "integer", nullable: false, comment: "修訂號，儲存時比對以偵測多人同時修改"),
                    name = table.Column<string>(type: "character varying(40)", maxLength: 40, nullable: false, comment: "按鍵名稱；同一子系統內不可重複"),
                    kind = table.Column<string>(type: "character varying(8)", maxLength: 8, nullable: false, comment: "類型：button 按一下執行一次、switch 開與關各自觸發"),
                    subsystem_id = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: false, comment: "所屬子系統，決定誰能按與顯示在哪個子系統"),
                    scope = table.Column<string>(type: "character varying(9)", maxLength: 9, nullable: false, comment: "顯示範圍：page 只在某一頁、subsystem 子系統所有頁面"),
                    page_id = table.Column<Guid>(type: "uuid", nullable: true, comment: "只在某一頁時的頁面；所有頁面為空")
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_virtual_buttons", x => x.id);
                    table.CheckConstraint("ck_virtual_buttons_kind", "kind IN ('button', 'switch')");
                    table.CheckConstraint("ck_virtual_buttons_scope", "(scope = 'page' AND page_id IS NOT NULL) OR (scope = 'subsystem' AND page_id IS NULL)");
                    table.ForeignKey(
                        name: "fk_virtual_buttons_page",
                        columns: x => new { x.subsystem_id, x.page_id },
                        principalTable: "site_subsystem_pages",
                        principalColumns: new[] { "subsystem_id", "page_id" },
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "fk_virtual_buttons_subsystem",
                        column: x => x.subsystem_id,
                        principalTable: "site_subsystems",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                },
                comment: "虛擬按鍵：放在圖控上，按下後觸發連動，也可被排程按下");

            migrationBuilder.CreateTable(
                name: "scada_control_group_members",
                columns: table => new
                {
                    group_id = table.Column<Guid>(type: "uuid", nullable: false, comment: "群組識別碼"),
                    position = table.Column<int>(type: "integer", nullable: false, comment: "成員顯示順序，0 起算"),
                    point_id = table.Column<Guid>(type: "uuid", nullable: true, comment: "控制的點位；點位刪除後清空，成員失效"),
                    value = table.Column<double>(type: "double precision", nullable: false, comment: "套用時的值（顯示單位）：開關 0／1、無段調光 %、檔位與多狀態為寫入值、其他數值為工程值"),
                    equipment_name = table.Column<string>(type: "text", nullable: false, comment: "加入時的設備名稱，供指出失效的成員"),
                    point_name = table.Column<string>(type: "text", nullable: false, comment: "加入時的點位名稱，供指出失效的成員")
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_control_group_members", x => new { x.group_id, x.position });
                    table.CheckConstraint("ck_control_group_members_position", "position >= 0");
                    table.ForeignKey(
                        name: "fk_control_group_members_group",
                        column: x => x.group_id,
                        principalTable: "scada_control_groups",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "fk_control_group_members_point",
                        column: x => x.point_id,
                        principalTable: "scada_points",
                        principalColumn: "id",
                        onDelete: ReferentialAction.SetNull);
                },
                comment: "控制群組成員與各自套用時的值");

            migrationBuilder.CreateTable(
                name: "scada_virtual_button_states",
                columns: table => new
                {
                    button_id = table.Column<Guid>(type: "uuid", nullable: false, comment: "按鍵識別碼"),
                    is_on = table.Column<bool>(type: "boolean", nullable: false, comment: "最後一次切換為開或關"),
                    changed_by = table.Column<string>(type: "character varying(128)", maxLength: 128, nullable: false, comment: "最後切換的帳號、排程或連動規則"),
                    changed_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false, comment: "最後切換時間")
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_virtual_button_states", x => x.button_id);
                    table.ForeignKey(
                        name: "fk_virtual_button_states_button",
                        column: x => x.button_id,
                        principalTable: "scada_virtual_buttons",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                },
                comment: "開關型按鍵目前的狀態；沒有資料列代表關");

            migrationBuilder.AddCheckConstraint(
                name: "ck_equipment_schedule_runs_kind",
                table: "scada_equipment_schedule_runs",
                sql: "\"Kind\" IN ('control', 'arming', 'button', 'group')");

            migrationBuilder.AddCheckConstraint(
                name: "ck_equipment_control_audit_target_kind",
                table: "scada_equipment_control_audit",
                sql: "\"TargetKind\" IN ('control', 'arming', 'rule', 'button', 'group')");

            migrationBuilder.CreateIndex(
                name: "ix_control_group_members_point",
                table: "scada_control_group_members",
                column: "point_id");

            migrationBuilder.CreateIndex(
                name: "ux_control_groups_name",
                table: "scada_control_groups",
                column: "name",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "ux_virtual_buttons_name",
                table: "scada_virtual_buttons",
                columns: new[] { "subsystem_id", "name" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // 舊版不認得按鍵與群組的紀錄，先清除才能還原檢查約束
            migrationBuilder.Sql("""DELETE FROM scada_equipment_schedule_runs WHERE "Kind" IN ('button', 'group')""");
            migrationBuilder.Sql("""DELETE FROM scada_equipment_control_audit WHERE "TargetKind" IN ('button', 'group')""");

            migrationBuilder.DropTable(
                name: "scada_control_group_members");

            migrationBuilder.DropTable(
                name: "scada_virtual_button_states");

            migrationBuilder.DropTable(
                name: "scada_control_groups");

            migrationBuilder.DropTable(
                name: "scada_virtual_buttons");

            migrationBuilder.DropCheckConstraint(
                name: "ck_equipment_schedule_runs_kind",
                table: "scada_equipment_schedule_runs");

            migrationBuilder.DropCheckConstraint(
                name: "ck_equipment_control_audit_target_kind",
                table: "scada_equipment_control_audit");

            migrationBuilder.AlterColumn<string>(
                name: "Outcome",
                table: "scada_equipment_schedule_runs",
                type: "text",
                nullable: false,
                comment: "結果：submitted 已送出或失敗原因",
                oldClrType: typeof(string),
                oldType: "text",
                oldComment: "結果：submitted 已送出，或未執行、失敗原因");

            migrationBuilder.AlterColumn<string>(
                name: "Kind",
                table: "scada_equipment_schedule_runs",
                type: "character varying(8)",
                maxLength: 8,
                nullable: false,
                comment: "對象種類：control 控制、arming 警報開關",
                oldClrType: typeof(string),
                oldType: "character varying(8)",
                oldMaxLength: 8,
                oldComment: "對象種類：control 控制、arming 警報開關、button 虛擬按鍵、group 控制群組");

            migrationBuilder.AlterColumn<Guid>(
                name: "PointId",
                table: "scada_equipment_schedule_runs",
                type: "uuid",
                nullable: false,
                comment: "對象點位識別碼；點位移除後保留，同一時間點仍不重複執行",
                oldClrType: typeof(Guid),
                oldType: "uuid",
                oldComment: "對象識別碼（點位、虛擬按鍵或控制群組）；對象移除後保留，同一時間點仍不重複執行");

            migrationBuilder.AlterColumn<string>(
                name: "TargetKind",
                table: "scada_equipment_control_audit",
                type: "character varying(16)",
                maxLength: 16,
                nullable: false,
                defaultValue: "control",
                comment: "對象種類：control 設備控制、arming 點位警報開關、rule 連動規則紀錄",
                oldClrType: typeof(string),
                oldType: "character varying(16)",
                oldMaxLength: 16,
                oldDefaultValue: "control",
                oldComment: "對象種類：control 設備控制、arming 點位警報開關、rule 連動規則紀錄、button 按下虛擬按鍵、group 套用控制群組");

            migrationBuilder.AlterColumn<string>(
                name: "Reason",
                table: "scada_equipment_control_audit",
                type: "character varying(32)",
                maxLength: 32,
                nullable: true,
                comment: "未執行或失敗原因：holiday 假日例外、invalidTarget 對象或值無效、forbidden 權限不足、superseded 被同時的指令覆蓋、writeFailed 寫入失敗、timedOut 回饋逾時、missed 停機錯過、inputUnavailable 輸入資料不可用、oscillation 震盪暫停、outOfRange 超出設定範圍",
                oldClrType: typeof(string),
                oldType: "character varying(32)",
                oldMaxLength: 32,
                oldNullable: true,
                oldComment: "未執行或失敗原因：holiday 假日例外、invalidTarget 對象或值無效、forbidden 權限不足、superseded 被同時的指令覆蓋、writeFailed 寫入失敗、timedOut 回饋逾時、missed 停機錯過、inputUnavailable 輸入資料不可用、oscillation 震盪暫停、outOfRange 超出設定範圍、paused 連動全部暫停、noRules 沒有連動使用");

            migrationBuilder.AddCheckConstraint(
                name: "ck_equipment_schedule_runs_kind",
                table: "scada_equipment_schedule_runs",
                sql: "\"Kind\" IN ('control', 'arming')");

            migrationBuilder.AddCheckConstraint(
                name: "ck_equipment_control_audit_target_kind",
                table: "scada_equipment_control_audit",
                sql: "\"TargetKind\" IN ('control', 'arming', 'rule')");
        }
    }
}

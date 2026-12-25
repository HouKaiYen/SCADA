using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Scada.Server.Database.Migrations
{
    /// <inheritdoc />
    public partial class AutomationRuleLog : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_equipment_control_audit_target_kind",
                table: "scada_equipment_control_audit");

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
                oldComment: "對象種類：control 設備控制、arming 點位警報開關");

            migrationBuilder.AlterColumn<string>(
                name: "Reason",
                table: "scada_equipment_control_audit",
                type: "character varying(32)",
                maxLength: 32,
                nullable: true,
                comment: "未執行或失敗原因：holiday 假日例外、invalidTarget 對象或值無效、forbidden 權限不足、superseded 被同時的指令覆蓋、writeFailed 寫入失敗、timedOut 回饋逾時、missed 停機錯過、inputUnavailable 輸入資料不可用、oscillation 震盪暫停",
                oldClrType: typeof(string),
                oldType: "character varying(32)",
                oldMaxLength: 32,
                oldNullable: true,
                oldComment: "未執行或失敗原因：holiday 假日例外、invalidTarget 對象或值無效、forbidden 權限不足、superseded 被同時的指令覆蓋、writeFailed 寫入失敗、timedOut 回饋逾時");

            migrationBuilder.AddColumn<string>(
                name: "Detail",
                table: "scada_equipment_control_audit",
                type: "text",
                nullable: true,
                comment: "紀錄動作的文字，或未執行原因的補充說明");

            migrationBuilder.AddCheckConstraint(
                name: "ck_equipment_control_audit_target_kind",
                table: "scada_equipment_control_audit",
                sql: "\"TargetKind\" IN ('control', 'arming', 'rule')");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_equipment_control_audit_target_kind",
                table: "scada_equipment_control_audit");

            migrationBuilder.DropColumn(
                name: "Detail",
                table: "scada_equipment_control_audit");

            migrationBuilder.AlterColumn<string>(
                name: "TargetKind",
                table: "scada_equipment_control_audit",
                type: "character varying(16)",
                maxLength: 16,
                nullable: false,
                defaultValue: "control",
                comment: "對象種類：control 設備控制、arming 點位警報開關",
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
                comment: "未執行或失敗原因：holiday 假日例外、invalidTarget 對象或值無效、forbidden 權限不足、superseded 被同時的指令覆蓋、writeFailed 寫入失敗、timedOut 回饋逾時",
                oldClrType: typeof(string),
                oldType: "character varying(32)",
                oldMaxLength: 32,
                oldNullable: true,
                oldComment: "未執行或失敗原因：holiday 假日例外、invalidTarget 對象或值無效、forbidden 權限不足、superseded 被同時的指令覆蓋、writeFailed 寫入失敗、timedOut 回饋逾時、missed 停機錯過、inputUnavailable 輸入資料不可用、oscillation 震盪暫停");

            migrationBuilder.AddCheckConstraint(
                name: "ck_equipment_control_audit_target_kind",
                table: "scada_equipment_control_audit",
                sql: "\"TargetKind\" IN ('control', 'arming')");
        }
    }
}

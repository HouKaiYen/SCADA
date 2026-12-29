using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Scada.Server.Database.Migrations
{
    /// <inheritdoc />
    public partial class AllowReleaseControlRecords : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_equipment_control_audit_target_kind",
                table: "scada_equipment_control_audit");

            migrationBuilder.AlterColumn<double>(
                name: "Value",
                table: "scada_equipment_control_audit",
                type: "double precision",
                nullable: false,
                comment: "要寫入的值；警報開關為 1 開啟、0 關閉；交還固定為 0",
                oldClrType: typeof(double),
                oldType: "double precision",
                oldComment: "要寫入的值；警報開關為 1 開啟、0 關閉");

            migrationBuilder.AlterColumn<string>(
                name: "TargetKind",
                table: "scada_equipment_control_audit",
                type: "character varying(16)",
                maxLength: 16,
                nullable: false,
                defaultValue: "control",
                comment: "對象種類：control 設備控制、arming 點位警報開關、rule 連動規則紀錄、button 按下虛擬按鍵、group 套用控制群組、release 交還設備自動控制",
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
                comment: "未執行或失敗原因：holiday 假日例外、invalidTarget 對象或值無效、forbidden 權限不足、superseded 被同時的指令覆蓋、writeFailed 寫入失敗、timedOut 回饋逾時、missed 停機錯過、inputUnavailable 輸入資料不可用、oscillation 震盪暫停、outOfRange 超出設定範圍、paused 連動全部暫停、noRules 沒有連動使用、notReleasable 點位不能交還",
                oldClrType: typeof(string),
                oldType: "character varying(32)",
                oldMaxLength: 32,
                oldNullable: true,
                oldComment: "未執行或失敗原因：holiday 假日例外、invalidTarget 對象或值無效、forbidden 權限不足、superseded 被同時的指令覆蓋、writeFailed 寫入失敗、timedOut 回饋逾時、missed 停機錯過、inputUnavailable 輸入資料不可用、oscillation 震盪暫停、outOfRange 超出設定範圍、paused 連動全部暫停、noRules 沒有連動使用");

            migrationBuilder.AddCheckConstraint(
                name: "ck_equipment_control_audit_target_kind",
                table: "scada_equipment_control_audit",
                sql: "\"TargetKind\" IN ('control', 'arming', 'rule', 'button', 'group', 'release')");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_equipment_control_audit_target_kind",
                table: "scada_equipment_control_audit");

            migrationBuilder.AlterColumn<double>(
                name: "Value",
                table: "scada_equipment_control_audit",
                type: "double precision",
                nullable: false,
                comment: "要寫入的值；警報開關為 1 開啟、0 關閉",
                oldClrType: typeof(double),
                oldType: "double precision",
                oldComment: "要寫入的值；警報開關為 1 開啟、0 關閉；交還固定為 0");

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
                oldComment: "對象種類：control 設備控制、arming 點位警報開關、rule 連動規則紀錄、button 按下虛擬按鍵、group 套用控制群組、release 交還設備自動控制");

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
                oldComment: "未執行或失敗原因：holiday 假日例外、invalidTarget 對象或值無效、forbidden 權限不足、superseded 被同時的指令覆蓋、writeFailed 寫入失敗、timedOut 回饋逾時、missed 停機錯過、inputUnavailable 輸入資料不可用、oscillation 震盪暫停、outOfRange 超出設定範圍、paused 連動全部暫停、noRules 沒有連動使用、notReleasable 點位不能交還");

            migrationBuilder.AddCheckConstraint(
                name: "ck_equipment_control_audit_target_kind",
                table: "scada_equipment_control_audit",
                sql: "\"TargetKind\" IN ('control', 'arming', 'rule', 'button', 'group')");
        }
    }
}

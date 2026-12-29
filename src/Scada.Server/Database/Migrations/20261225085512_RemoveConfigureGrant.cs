using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Scada.Server.Database.Migrations
{
    /// <inheritdoc />
    public partial class RemoveConfigureGrant : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_role_subsystem_grants_action",
                table: "scada_role_subsystem_grants");

            // 這個動作從未有功能依它放行，移除不影響任何帳號能做的事；還原時不會補回
            migrationBuilder.Sql("DELETE FROM scada_role_subsystem_grants WHERE action = 'configure'");

            migrationBuilder.AlterColumn<string>(
                name: "action",
                table: "scada_role_subsystem_grants",
                type: "character varying(32)",
                maxLength: 32,
                nullable: false,
                comment: "動作：view、scheduleTime、scheduleTargets、schedulePublish、controlStart、controlStop、controlSetpoint",
                oldClrType: typeof(string),
                oldType: "character varying(32)",
                oldMaxLength: 32,
                oldComment: "動作：view、scheduleTime、scheduleTargets、schedulePublish、controlStart、controlStop、controlSetpoint、configure");

            migrationBuilder.AddCheckConstraint(
                name: "ck_role_subsystem_grants_action",
                table: "scada_role_subsystem_grants",
                sql: "action IN ('view', 'scheduleTime', 'scheduleTargets', 'schedulePublish', 'controlStart', 'controlStop', 'controlSetpoint')");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_role_subsystem_grants_action",
                table: "scada_role_subsystem_grants");

            migrationBuilder.AlterColumn<string>(
                name: "action",
                table: "scada_role_subsystem_grants",
                type: "character varying(32)",
                maxLength: 32,
                nullable: false,
                comment: "動作：view、scheduleTime、scheduleTargets、schedulePublish、controlStart、controlStop、controlSetpoint、configure",
                oldClrType: typeof(string),
                oldType: "character varying(32)",
                oldMaxLength: 32,
                oldComment: "動作：view、scheduleTime、scheduleTargets、schedulePublish、controlStart、controlStop、controlSetpoint");

            migrationBuilder.AddCheckConstraint(
                name: "ck_role_subsystem_grants_action",
                table: "scada_role_subsystem_grants",
                sql: "action IN ('view', 'scheduleTime', 'scheduleTargets', 'schedulePublish', 'controlStart', 'controlStop', 'controlSetpoint', 'configure')");
        }
    }
}

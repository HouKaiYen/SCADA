using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

#pragma warning disable CA1814 // Prefer jagged arrays over multidimensional

namespace Scada.Server.Database.Migrations
{
    /// <inheritdoc />
    public partial class AccessRoles : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "scada_accounts_role_check",
                table: "scada_accounts");

            migrationBuilder.AlterColumn<string>(
                name: "role",
                table: "scada_accounts",
                type: "character varying(64)",
                nullable: false,
                oldClrType: typeof(string),
                oldType: "text");

            migrationBuilder.CreateTable(
                name: "scada_roles",
                columns: table => new
                {
                    id = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    name = table.Column<string>(type: "character varying(160)", maxLength: 160, nullable: false),
                    is_built_in = table.Column<bool>(type: "boolean", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_scada_roles", x => x.id);
                });

            migrationBuilder.CreateTable(
                name: "scada_role_grants",
                columns: table => new
                {
                    role_id = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    resource_type = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    resource_id = table.Column<string>(type: "character varying(128)", maxLength: 128, nullable: false),
                    action = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_scada_role_grants", x => new { x.role_id, x.resource_type, x.resource_id, x.action });
                    table.ForeignKey(
                        name: "FK_scada_role_grants_scada_roles_role_id",
                        column: x => x.role_id,
                        principalTable: "scada_roles",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.InsertData(
                table: "scada_roles",
                columns: new[] { "id", "is_built_in", "name" },
                values: new object[,]
                {
                    { "administrator", true, "管理員" },
                    { "engineer", true, "工程人員" },
                    { "operator", true, "操作員" },
                    { "viewer", true, "唯讀" }
                });

            migrationBuilder.CreateIndex(
                name: "IX_scada_accounts_role",
                table: "scada_accounts",
                column: "role");

            migrationBuilder.AddForeignKey(
                name: "FK_scada_accounts_scada_roles_role",
                table: "scada_accounts",
                column: "role",
                principalTable: "scada_roles",
                principalColumn: "id",
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_scada_accounts_scada_roles_role",
                table: "scada_accounts");

            migrationBuilder.DropTable(
                name: "scada_role_grants");

            migrationBuilder.DropTable(
                name: "scada_roles");

            migrationBuilder.DropIndex(
                name: "IX_scada_accounts_role",
                table: "scada_accounts");

            migrationBuilder.AlterColumn<string>(
                name: "role",
                table: "scada_accounts",
                type: "text",
                nullable: false,
                oldClrType: typeof(string),
                oldType: "character varying(64)");

            migrationBuilder.AddCheckConstraint(
                name: "scada_accounts_role_check",
                table: "scada_accounts",
                sql: "role IN ('administrator', 'engineer', 'operator', 'viewer')");
        }
    }
}

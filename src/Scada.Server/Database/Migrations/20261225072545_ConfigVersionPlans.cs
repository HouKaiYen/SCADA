using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Scada.Server.Database.Migrations
{
    /// <inheritdoc />
    public partial class ConfigVersionPlans : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "scada_config_version_plans",
                columns: table => new
                {
                    version_id = table.Column<Guid>(type: "uuid", nullable: false, comment: "版本識別碼"),
                    plan_id = table.Column<Guid>(type: "uuid", nullable: false, comment: "平面圖識別碼")
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_config_version_plans", x => new { x.version_id, x.plan_id });
                    table.ForeignKey(
                        name: "fk_config_version_plans_plan",
                        column: x => x.plan_id,
                        principalTable: "site_plans",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "fk_config_version_plans_version",
                        column: x => x.version_id,
                        principalTable: "scada_config_versions",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                },
                comment: "工程設定版本用到的平面圖，使圖檔保留到版本刪除");

            migrationBuilder.CreateIndex(
                name: "ix_config_version_plans_plan",
                table: "scada_config_version_plans",
                column: "plan_id");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "scada_config_version_plans");
        }
    }
}

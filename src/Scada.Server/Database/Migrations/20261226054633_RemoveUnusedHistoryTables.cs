using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Scada.Server.Database.Migrations
{
    /// <inheritdoc />
    public partial class RemoveUnusedHistoryTables : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "scada_demand_simulation_runs");

            migrationBuilder.DropTable(
                name: "scada_point_binding_changes");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "scada_demand_simulation_runs",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false, comment: "執行識別碼"),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false, comment: "執行時間"),
                    ReplayJson = table.Column<string>(type: "jsonb", nullable: false, comment: "模擬過程，供重播"),
                    StageCount = table.Column<int>(type: "integer", nullable: false, comment: "卸載段數")
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_scada_demand_simulation_runs", x => x.Id);
                },
                comment: "需量卸載模擬的執行紀錄");

            migrationBuilder.CreateTable(
                name: "scada_point_binding_changes",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false, comment: "紀錄識別碼"),
                    Actor = table.Column<string>(type: "text", nullable: false, comment: "變更者帳號"),
                    Address = table.Column<string>(type: "text", nullable: false, comment: "變更後位址"),
                    ChangedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false, comment: "變更時間"),
                    PointId = table.Column<Guid>(type: "uuid", nullable: false, comment: "點位識別碼"),
                    PreviousAddress = table.Column<string>(type: "text", nullable: false, comment: "變更前位址")
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_scada_point_binding_changes", x => x.Id);
                },
                comment: "點位位址變更紀錄");

            migrationBuilder.CreateIndex(
                name: "IX_scada_demand_simulation_runs_CreatedAt",
                table: "scada_demand_simulation_runs",
                column: "CreatedAt");

            migrationBuilder.CreateIndex(
                name: "IX_scada_point_binding_changes_PointId_ChangedAt",
                table: "scada_point_binding_changes",
                columns: new[] { "PointId", "ChangedAt" });
        }
    }
}

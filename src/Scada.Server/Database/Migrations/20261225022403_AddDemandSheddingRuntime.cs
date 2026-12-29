using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Scada.Server.Database.Migrations
{
    /// <inheritdoc />
    public partial class AddDemandSheddingRuntime : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "scada_demand_shedding_events",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false, comment: "事件識別碼"),
                    stage = table.Column<int>(type: "integer", nullable: false, comment: "階段編號"),
                    direction = table.Column<string>(type: "character varying(8)", maxLength: 8, nullable: false, comment: "shed 卸載、restore 復歸"),
                    occurred_at = table.Column<DateTime>(type: "timestamp with time zone", nullable: false, comment: "發生時間（UTC）"),
                    demand_kw = table.Column<double>(type: "double precision", nullable: false, comment: "當時的實際需量（kW）")
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_demand_shedding_events", x => x.id);
                    table.CheckConstraint("ck_demand_shedding_events_direction", "direction IN ('shed', 'restore')");
                },
                comment: "需量卸載與復歸的事件");

            migrationBuilder.CreateTable(
                name: "scada_demand_shedding_active",
                columns: table => new
                {
                    stage = table.Column<int>(type: "integer", nullable: false, comment: "階段編號"),
                    event_id = table.Column<Guid>(type: "uuid", nullable: false, comment: "卸載事件識別碼")
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_demand_shedding_active", x => x.stage);
                    table.ForeignKey(
                        name: "fk_demand_shedding_active_event",
                        column: x => x.event_id,
                        principalTable: "scada_demand_shedding_events",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                },
                comment: "目前已卸載的階段，重新啟動後接著執行");

            migrationBuilder.CreateTable(
                name: "scada_demand_shedding_commands",
                columns: table => new
                {
                    event_id = table.Column<Guid>(type: "uuid", nullable: false, comment: "事件識別碼"),
                    equipment_id = table.Column<Guid>(type: "uuid", nullable: false, comment: "設備識別碼；設備刪除後仍保留紀錄"),
                    equipment_name = table.Column<string>(type: "text", nullable: false, comment: "當時的設備名稱"),
                    position = table.Column<int>(type: "integer", nullable: false, comment: "階段內的順序"),
                    point_id = table.Column<Guid>(type: "uuid", nullable: true, comment: "啟停點位；找不到唯一的啟停點時為空"),
                    running_before = table.Column<bool>(type: "boolean", nullable: true, comment: "送出前是否在運轉；讀不到時為空"),
                    result = table.Column<string>(type: "character varying(8)", maxLength: 8, nullable: false, comment: "結果：pending 待送、written 已寫入、failed 失敗、skipped 未下命令"),
                    reason = table.Column<string>(type: "text", nullable: true, comment: "未下命令或失敗的原因"),
                    feedback = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: true, comment: "實際值確認結果")
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_demand_shedding_commands", x => new { x.event_id, x.equipment_id });
                    table.CheckConstraint("ck_demand_shedding_commands_result", "result IN ('pending', 'written', 'failed', 'skipped')");
                    table.ForeignKey(
                        name: "fk_demand_shedding_commands_event",
                        column: x => x.event_id,
                        principalTable: "scada_demand_shedding_events",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                },
                comment: "事件中每台設備的命令結果");

            migrationBuilder.CreateIndex(
                name: "ix_demand_shedding_events_time",
                table: "scada_demand_shedding_events",
                column: "occurred_at");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "scada_demand_shedding_active");

            migrationBuilder.DropTable(
                name: "scada_demand_shedding_commands");

            migrationBuilder.DropTable(
                name: "scada_demand_shedding_events");
        }
    }
}

using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Scada.Server.Database.Migrations
{
    /// <inheritdoc />
    public partial class AlarmEvents : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "scada_alarm_rules",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    name = table.Column<string>(type: "character varying(160)", maxLength: 160, nullable: false),
                    category = table.Column<string>(type: "character varying(80)", maxLength: 80, nullable: false),
                    priority = table.Column<int>(type: "integer", nullable: false),
                    page_path = table.Column<string>(type: "character varying(256)", maxLength: 256, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_scada_alarm_rules", x => x.id);
                    table.CheckConstraint("ck_alarm_priority", "priority BETWEEN 1 AND 5");
                });

            migrationBuilder.CreateTable(
                name: "scada_alarm_events",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    rule_id = table.Column<Guid>(type: "uuid", nullable: false),
                    raised_at = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    recovered_at = table.Column<DateTime>(type: "timestamp with time zone", nullable: true),
                    acknowledged_at = table.Column<DateTime>(type: "timestamp with time zone", nullable: true),
                    acknowledged_by = table.Column<string>(type: "character varying(80)", maxLength: 80, nullable: true),
                    incomplete = table.Column<bool>(type: "boolean", nullable: false),
                    triggered_point_ids = table.Column<Guid[]>(type: "uuid[]", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_scada_alarm_events", x => x.id);
                    table.ForeignKey(
                        name: "FK_scada_alarm_events_scada_alarm_rules_rule_id",
                        column: x => x.rule_id,
                        principalTable: "scada_alarm_rules",
                        principalColumn: "id");
                });

            migrationBuilder.CreateTable(
                name: "scada_alarm_sources",
                columns: table => new
                {
                    rule_id = table.Column<Guid>(type: "uuid", nullable: false),
                    point_id = table.Column<Guid>(type: "uuid", nullable: false),
                    active_value = table.Column<double>(type: "double precision", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_scada_alarm_sources", x => new { x.rule_id, x.point_id });
                    table.ForeignKey(
                        name: "FK_scada_alarm_sources_scada_alarm_rules_rule_id",
                        column: x => x.rule_id,
                        principalTable: "scada_alarm_rules",
                        principalColumn: "id");
                    table.ForeignKey(
                        name: "FK_scada_alarm_sources_scada_points_point_id",
                        column: x => x.point_id,
                        principalTable: "scada_points",
                        principalColumn: "id");
                });

            migrationBuilder.CreateIndex(
                name: "IX_scada_alarm_events_raised_at_id",
                table: "scada_alarm_events",
                columns: new[] { "raised_at", "id" });

            migrationBuilder.CreateIndex(
                name: "IX_scada_alarm_events_rule_id",
                table: "scada_alarm_events",
                column: "rule_id",
                unique: true,
                filter: "recovered_at IS NULL");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "scada_alarm_events");

            migrationBuilder.DropTable(
                name: "scada_alarm_sources");

            migrationBuilder.DropTable(
                name: "scada_alarm_rules");
        }
    }
}

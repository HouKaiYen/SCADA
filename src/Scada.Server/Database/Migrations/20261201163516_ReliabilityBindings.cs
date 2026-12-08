using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Scada.Server.Database.Migrations
{
    /// <inheritdoc />
    public partial class ReliabilityBindings : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "scada_reliability_bindings",
                columns: table => new
                {
                    device_id = table.Column<Guid>(type: "uuid", nullable: false),
                    effective_at = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    operating_point_id = table.Column<Guid>(type: "uuid", nullable: false),
                    operating_value = table.Column<double>(type: "double precision", nullable: false),
                    fault_point_id = table.Column<Guid>(type: "uuid", nullable: false),
                    fault_value = table.Column<double>(type: "double precision", nullable: false),
                    valid_for_seconds = table.Column<int>(type: "integer", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_scada_reliability_bindings", x => new { x.device_id, x.effective_at });
                    table.CheckConstraint("scada_reliability_valid_for_check", "valid_for_seconds BETWEEN 1 AND 86400");
                    table.ForeignKey(
                        name: "FK_scada_reliability_bindings_scada_devices_device_id",
                        column: x => x.device_id,
                        principalTable: "scada_devices",
                        principalColumn: "id");
                    table.ForeignKey(
                        name: "FK_scada_reliability_bindings_scada_points_fault_point_id",
                        column: x => x.fault_point_id,
                        principalTable: "scada_points",
                        principalColumn: "id");
                    table.ForeignKey(
                        name: "FK_scada_reliability_bindings_scada_points_operating_point_id",
                        column: x => x.operating_point_id,
                        principalTable: "scada_points",
                        principalColumn: "id");
                });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "scada_reliability_bindings");
        }
    }
}

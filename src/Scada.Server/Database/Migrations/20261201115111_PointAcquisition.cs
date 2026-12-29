using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Scada.Server.Database.Migrations
{
    /// <inheritdoc />
    public partial class PointAcquisition : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "protocol",
                table: "scada_devices",
                type: "text",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "scada_point_samples",
                columns: table => new
                {
                    point_id = table.Column<Guid>(type: "uuid", nullable: false),
                    sampled_at = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    value = table.Column<double>(type: "double precision", nullable: true),
                    quality = table.Column<string>(type: "text", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("scada_point_samples_pkey", x => new { x.point_id, x.sampled_at });
                    table.CheckConstraint("scada_point_samples_quality_check", "(quality = 'good' AND value IS NOT NULL) OR (quality = 'communicationLost' AND value IS NULL)");
                    table.ForeignKey(
                        name: "scada_point_samples_point_id_fkey",
                        column: x => x.point_id,
                        principalTable: "scada_points",
                        principalColumn: "id");
                });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "scada_point_samples");

            migrationBuilder.DropColumn(
                name: "protocol",
                table: "scada_devices");
        }
    }
}

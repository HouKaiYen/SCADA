using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Scada.Server.Database.Migrations
{
    /// <inheritdoc />
    public partial class PointDecoding : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "scada_point_samples_quality_check",
                table: "scada_point_samples");

            migrationBuilder.CreateTable(
                name: "scada_point_decoding",
                columns: table => new
                {
                    point_id = table.Column<Guid>(type: "uuid", nullable: false),
                    revision = table.Column<int>(type: "integer", nullable: false),
                    definition = table.Column<string>(type: "jsonb", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_scada_point_decoding", x => x.point_id);
                    table.ForeignKey(
                        name: "FK_scada_point_decoding_scada_points_point_id",
                        column: x => x.point_id,
                        principalTable: "scada_points",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.AddCheckConstraint(
                name: "scada_point_samples_quality_check",
                table: "scada_point_samples",
                sql: "(quality = 'good' AND value IS NOT NULL) OR (quality IN ('communicationLost', 'indeterminate') AND value IS NULL)");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "scada_point_decoding");

            migrationBuilder.DropCheckConstraint(
                name: "scada_point_samples_quality_check",
                table: "scada_point_samples");

            migrationBuilder.Sql("UPDATE scada_point_samples SET quality = 'communicationLost' WHERE quality = 'indeterminate';");
            migrationBuilder.AddCheckConstraint(
                name: "scada_point_samples_quality_check",
                table: "scada_point_samples",
                sql: "(quality = 'good' AND value IS NOT NULL) OR (quality = 'communicationLost' AND value IS NULL)");
        }
    }
}

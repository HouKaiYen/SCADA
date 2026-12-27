using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Scada.Server.Database.Migrations
{
    /// <inheritdoc />
    public partial class DemandSampleInterval : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "sample_interval_sec",
                table: "scada_demand_shedding_settings",
                type: "integer",
                nullable: false,
                defaultValue: 5,
                comment: "需量取樣間隔（秒，1 到 30）");

            migrationBuilder.AddCheckConstraint(
                name: "ck_demand_shedding_settings_sample_interval",
                table: "scada_demand_shedding_settings",
                sql: "sample_interval_sec BETWEEN 1 AND 30");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_demand_shedding_settings_sample_interval",
                table: "scada_demand_shedding_settings");

            migrationBuilder.DropColumn(
                name: "sample_interval_sec",
                table: "scada_demand_shedding_settings");
        }
    }
}

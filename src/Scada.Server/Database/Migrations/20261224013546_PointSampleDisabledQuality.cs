using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Scada.Server.Database.Migrations
{
    /// <inheritdoc />
    public partial class PointSampleDisabledQuality : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "scada_point_samples_quality_check",
                table: "scada_point_samples");

            migrationBuilder.AlterColumn<string>(
                name: "quality",
                table: "scada_point_samples",
                type: "text",
                nullable: false,
                comment: "資料品質：good 正常、communicationLost 通訊中斷、indeterminate 無法判定、disabled 已停用",
                oldClrType: typeof(string),
                oldType: "text",
                oldComment: "資料品質：good 正常、communicationLost 通訊中斷、indeterminate 無法判定");

            migrationBuilder.AddCheckConstraint(
                name: "scada_point_samples_quality_check",
                table: "scada_point_samples",
                sql: "(quality = 'good' AND value IS NOT NULL) OR (quality IN ('communicationLost', 'indeterminate', 'disabled') AND value IS NULL)");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "scada_point_samples_quality_check",
                table: "scada_point_samples");

            migrationBuilder.AlterColumn<string>(
                name: "quality",
                table: "scada_point_samples",
                type: "text",
                nullable: false,
                comment: "資料品質：good 正常、communicationLost 通訊中斷、indeterminate 無法判定",
                oldClrType: typeof(string),
                oldType: "text",
                oldComment: "資料品質：good 正常、communicationLost 通訊中斷、indeterminate 無法判定、disabled 已停用");

            migrationBuilder.AddCheckConstraint(
                name: "scada_point_samples_quality_check",
                table: "scada_point_samples",
                sql: "(quality = 'good' AND value IS NOT NULL) OR (quality IN ('communicationLost', 'indeterminate') AND value IS NULL)");
        }
    }
}

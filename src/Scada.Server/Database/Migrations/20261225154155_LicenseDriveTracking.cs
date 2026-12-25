using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Scada.Server.Database.Migrations
{
    /// <inheritdoc />
    public partial class LicenseDriveTracking : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "last_present_at",
                table: "scada_offline_license",
                type: "timestamp with time zone",
                nullable: false,
                defaultValueSql: "now()",
                comment: "最後一次讀到授權隨身碟的時間");

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "latest_at",
                table: "scada_offline_license",
                type: "timestamp with time zone",
                nullable: false,
                defaultValueSql: "now()",
                comment: "曾經到達的最晚時間，用來判斷到期，調回電腦時間不會變小");

            migrationBuilder.AddColumn<int>(
                name: "missing_seconds",
                table: "scada_offline_license",
                type: "integer",
                nullable: false,
                defaultValue: 0,
                comment: "授權隨身碟已移除的秒數，取時鐘與累計執行時間較大者；插著時為 0");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "last_present_at",
                table: "scada_offline_license");

            migrationBuilder.DropColumn(
                name: "latest_at",
                table: "scada_offline_license");

            migrationBuilder.DropColumn(
                name: "missing_seconds",
                table: "scada_offline_license");
        }
    }
}

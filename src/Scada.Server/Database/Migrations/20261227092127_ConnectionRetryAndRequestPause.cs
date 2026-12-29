using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Scada.Server.Database.Migrations
{
    /// <inheritdoc />
    public partial class ConnectionRetryAndRequestPause : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "request_pause_ms",
                table: "scada_modbus_connections",
                type: "integer",
                nullable: false,
                defaultValue: 0,
                comment: "前一次詢問結束到下一次詢問之間至少隔多久（毫秒），0–5000；0 為不等待");

            migrationBuilder.AddColumn<int>(
                name: "retry_after_sec",
                table: "scada_modbus_connections",
                type: "integer",
                nullable: false,
                defaultValue: 10,
                comment: "同線還有其他設備正常時，斷線的設備隔多久再試（秒），1–3600");

            migrationBuilder.AddCheckConstraint(
                name: "ck_modbus_connection_request_pause",
                table: "scada_modbus_connections",
                sql: "request_pause_ms BETWEEN 0 AND 5000");

            migrationBuilder.AddCheckConstraint(
                name: "ck_modbus_connection_retry_after",
                table: "scada_modbus_connections",
                sql: "retry_after_sec BETWEEN 1 AND 3600");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_modbus_connection_request_pause",
                table: "scada_modbus_connections");

            migrationBuilder.DropCheckConstraint(
                name: "ck_modbus_connection_retry_after",
                table: "scada_modbus_connections");

            migrationBuilder.DropColumn(
                name: "request_pause_ms",
                table: "scada_modbus_connections");

            migrationBuilder.DropColumn(
                name: "retry_after_sec",
                table: "scada_modbus_connections");
        }
    }
}

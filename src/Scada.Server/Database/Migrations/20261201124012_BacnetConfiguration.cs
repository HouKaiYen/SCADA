using System;
using System.Net;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Scada.Server.Database.Migrations
{
    /// <inheritdoc />
    public partial class BacnetConfiguration : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "scada_bacnet_devices",
                columns: table => new
                {
                    device_id = table.Column<Guid>(type: "uuid", nullable: false),
                    address = table.Column<IPAddress>(type: "inet", nullable: false),
                    port = table.Column<int>(type: "integer", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_scada_bacnet_devices", x => x.device_id);
                    table.CheckConstraint("ck_bacnet_ip_endpoint", "family(address) = 4 AND masklen(address) = 32 AND port BETWEEN 1 AND 65535");
                    table.ForeignKey(
                        name: "FK_scada_bacnet_devices_scada_devices_device_id",
                        column: x => x.device_id,
                        principalTable: "scada_devices",
                        principalColumn: "id");
                });

            migrationBuilder.CreateTable(
                name: "scada_bacnet_points",
                columns: table => new
                {
                    point_id = table.Column<Guid>(type: "uuid", nullable: false),
                    object_type = table.Column<int>(type: "integer", nullable: false),
                    object_instance = table.Column<int>(type: "integer", nullable: false),
                    property_id = table.Column<int>(type: "integer", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_scada_bacnet_points", x => x.point_id);
                    table.CheckConstraint("ck_bacnet_object_property", "object_type BETWEEN 0 AND 1023 AND object_instance BETWEEN 0 AND 4194302 AND property_id BETWEEN 0 AND 4194303");
                    table.ForeignKey(
                        name: "FK_scada_bacnet_points_scada_points_point_id",
                        column: x => x.point_id,
                        principalTable: "scada_points",
                        principalColumn: "id");
                });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "scada_bacnet_devices");

            migrationBuilder.DropTable(
                name: "scada_bacnet_points");
        }
    }
}

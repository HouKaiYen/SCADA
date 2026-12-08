using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Scada.Server.Modules.Accounts;

#nullable disable

namespace Scada.Server.Database.Migrations
{
    /// <inheritdoc />
    public partial class Baseline : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "scada_accounts",
                columns: table => new
                {
                    username = table.Column<string>(type: "text", nullable: false),
                    password_hash = table.Column<string>(type: "text", nullable: false),
                    role = table.Column<string>(type: "text", nullable: false),
                    password_change_required = table.Column<bool>(type: "boolean", nullable: false, defaultValue: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("scada_accounts_pkey", x => x.username);
                    table.CheckConstraint("scada_accounts_role_check", "role IN ('administrator', 'engineer', 'operator', 'viewer')");
                });

            migrationBuilder.CreateTable(
                name: "scada_device_categories",
                columns: table => new
                {
                    code = table.Column<string>(type: "text", nullable: false),
                    name = table.Column<string>(type: "text", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("scada_device_categories_pkey", x => x.code);
                });

            migrationBuilder.CreateTable(
                name: "scada_offline_license",
                columns: table => new
                {
                    singleton = table.Column<bool>(type: "boolean", nullable: false, defaultValueSql: "true"),
                    payload = table.Column<string>(type: "text", nullable: false),
                    signature = table.Column<string>(type: "text", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("scada_offline_license_pkey", x => x.singleton);
                    table.CheckConstraint("scada_offline_license_singleton_check", "singleton");
                });

            migrationBuilder.CreateTable(
                name: "scada_devices",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false, defaultValueSql: "gen_random_uuid()"),
                    category_code = table.Column<string>(type: "text", nullable: false),
                    name = table.Column<string>(type: "text", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("scada_devices_pkey", x => x.id);
                    table.CheckConstraint("scada_devices_name_check", "length(trim(name)) > 0");
                    table.ForeignKey(
                        name: "scada_devices_category_code_fkey",
                        column: x => x.category_code,
                        principalTable: "scada_device_categories",
                        principalColumn: "code");
                });

            migrationBuilder.CreateTable(
                name: "scada_points",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false, defaultValueSql: "gen_random_uuid()"),
                    device_id = table.Column<Guid>(type: "uuid", nullable: false),
                    name = table.Column<string>(type: "text", nullable: false),
                    enabled = table.Column<bool>(type: "boolean", nullable: false, defaultValue: false),
                    is_calculated = table.Column<bool>(type: "boolean", nullable: false, defaultValue: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("scada_points_pkey", x => x.id);
                    table.CheckConstraint("scada_points_name_check", "length(trim(name)) > 0");
                    table.ForeignKey(
                        name: "scada_points_device_id_fkey",
                        column: x => x.device_id,
                        principalTable: "scada_devices",
                        principalColumn: "id");
                });

            migrationBuilder.CreateTable(
                name: "scada_point_bindings",
                columns: table => new
                {
                    point_id = table.Column<Guid>(type: "uuid", nullable: false),
                    address = table.Column<string>(type: "text", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("scada_point_bindings_pkey", x => x.point_id);
                    table.CheckConstraint("scada_point_bindings_address_check", "length(trim(address)) > 0");
                    table.ForeignKey(
                        name: "scada_point_bindings_point_id_fkey",
                        column: x => x.point_id,
                        principalTable: "scada_points",
                        principalColumn: "id");
                });
            migrationBuilder.InsertData(
                table: "scada_device_categories",
                columns: ["code", "name"],
                values: new object[,]
                {
                    { "ventilation", "送排風" }, { "water", "給排水" }, { "security", "安全" },
                    { "power", "電力" }, { "fire", "消防" }, { "lighting", "照明" },
                    { "intercom", "對講機" }, { "parking", "停管" }, { "elevator", "電梯" },
                    { "surveillance", "監視" }, { "hvac", "空調" }, { "access-control", "門禁" }
                });
            migrationBuilder.InsertData(
                table: "scada_accounts",
                columns: ["username", "password_hash", "role", "password_change_required"],
                values: ["admin", AccountService.HashInitialPassword(), "administrator", true]);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder) =>
            throw new NotSupportedException("Reverting the baseline would remove SCADA data.");
    }
}

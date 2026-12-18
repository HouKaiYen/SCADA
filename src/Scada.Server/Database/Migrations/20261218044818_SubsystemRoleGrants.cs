using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Scada.Server.Database.Migrations
{
    /// <inheritdoc />
    public partial class SubsystemRoleGrants : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "scada_role_equipment_exceptions",
                columns: table => new
                {
                    role_id = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false, comment: "角色代碼"),
                    equipment_id = table.Column<Guid>(type: "uuid", nullable: false, comment: "設備識別碼")
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_role_equipment_exceptions", x => new { x.role_id, x.equipment_id });
                    table.ForeignKey(
                        name: "FK_scada_role_equipment_exceptions_scada_equipment_equipment_id",
                        column: x => x.equipment_id,
                        principalTable: "scada_equipment",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_scada_role_equipment_exceptions_scada_roles_role_id",
                        column: x => x.role_id,
                        principalTable: "scada_roles",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                },
                comment: "角色對單一設備的例外：有列時該設備的排程與控制改依例外動作，不沿用子系統授權");

            migrationBuilder.CreateTable(
                name: "scada_role_subsystem_grants",
                columns: table => new
                {
                    role_id = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false, comment: "角色代碼"),
                    subsystem_id = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: false, comment: "子系統代碼，合法清單由伺服器常數定義"),
                    action = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: false, comment: "動作：view、scheduleTime、scheduleTargets、schedulePublish、controlStart、controlStop、controlSetpoint、configure")
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_role_subsystem_grants", x => new { x.role_id, x.subsystem_id, x.action });
                    table.CheckConstraint("ck_role_subsystem_grants_action", "action IN ('view', 'scheduleTime', 'scheduleTargets', 'schedulePublish', 'controlStart', 'controlStop', 'controlSetpoint', 'configure')");
                    table.ForeignKey(
                        name: "FK_scada_role_subsystem_grants_scada_roles_role_id",
                        column: x => x.role_id,
                        principalTable: "scada_roles",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                },
                comment: "角色在子系統被授權的動作；勾選子系統即涵蓋其全部設備與頁面，含之後新增的");

            migrationBuilder.CreateTable(
                name: "scada_role_switches",
                columns: table => new
                {
                    role_id = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false, comment: "角色代碼"),
                    @switch = table.Column<string>(name: "switch", type: "character varying(32)", maxLength: 32, nullable: false, comment: "開關：automationSwitch（開關連動，含連動總開關）、loadSheddingSwitch（開關需量卸載連動）")
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_role_switches", x => new { x.role_id, x.@switch });
                    table.CheckConstraint("ck_role_switches_switch", "switch IN ('automationSwitch', 'loadSheddingSwitch')");
                    table.ForeignKey(
                        name: "FK_scada_role_switches_scada_roles_role_id",
                        column: x => x.role_id,
                        principalTable: "scada_roles",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                },
                comment: "角色的全案場開關權限（開關連動、開關需量卸載連動），不屬於任何子系統");

            migrationBuilder.CreateTable(
                name: "scada_role_equipment_exception_actions",
                columns: table => new
                {
                    role_id = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false, comment: "角色代碼"),
                    equipment_id = table.Column<Guid>(type: "uuid", nullable: false, comment: "設備識別碼"),
                    action = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: false, comment: "允許的排程或控制動作：scheduleTime、scheduleTargets、schedulePublish、controlStart、controlStop、controlSetpoint")
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_role_equipment_exception_actions", x => new { x.role_id, x.equipment_id, x.action });
                    table.CheckConstraint("ck_role_equipment_exception_actions_action", "action IN ('scheduleTime', 'scheduleTargets', 'schedulePublish', 'controlStart', 'controlStop', 'controlSetpoint')");
                    table.ForeignKey(
                        name: "FK_scada_role_equipment_exception_actions_scada_role_equipment~",
                        columns: x => new { x.role_id, x.equipment_id },
                        principalTable: "scada_role_equipment_exceptions",
                        principalColumns: new[] { "role_id", "equipment_id" },
                        onDelete: ReferentialAction.Cascade);
                },
                comment: "設備例外允許的動作；沒有列代表該設備排程與控制全部排除");

            // 內建角色套用新的預設權限（工程人員由程式視為全權，不存列）。之後新增的子系統由工程人員在角色頁補授權。
            migrationBuilder.Sql("""
                INSERT INTO scada_role_subsystem_grants (role_id, subsystem_id, action)
                SELECT 'administrator', subsystem.id, action.name
                FROM unnest(ARRAY['hvac', 'power', 'energy', 'lighting', 'intercom', 'ventilation', 'water', 'safety', 'fire', 'parking', 'elevator', 'surveillance', 'access']) AS subsystem(id)
                CROSS JOIN unnest(ARRAY['view', 'scheduleTime', 'schedulePublish', 'controlStart', 'controlStop', 'controlSetpoint']) AS action(name)
                """);

            migrationBuilder.Sql("""
                INSERT INTO scada_role_subsystem_grants (role_id, subsystem_id, action)
                SELECT 'operator', subsystem.id, action.name
                FROM unnest(ARRAY['hvac', 'power', 'energy', 'lighting', 'intercom', 'ventilation', 'water', 'safety', 'fire', 'parking', 'elevator', 'surveillance', 'access']) AS subsystem(id)
                CROSS JOIN unnest(ARRAY['view', 'controlStart', 'controlStop', 'controlSetpoint']) AS action(name)
                """);

            migrationBuilder.Sql("""
                INSERT INTO scada_role_subsystem_grants (role_id, subsystem_id, action)
                SELECT 'viewer', subsystem.id, action.name
                FROM unnest(ARRAY['hvac', 'power', 'energy', 'lighting', 'intercom', 'ventilation', 'water', 'safety', 'fire', 'parking', 'elevator', 'surveillance', 'access']) AS subsystem(id)
                CROSS JOIN unnest(ARRAY['view']) AS action(name)
                """);

            migrationBuilder.Sql("""
                INSERT INTO scada_role_switches (role_id, switch)
                SELECT role.id, item.name FROM (VALUES ('administrator')) AS role(id)
                CROSS JOIN (VALUES ('automationSwitch'), ('loadSheddingSwitch')) AS item(name)
                """);

            // 自訂角色：舊的圖控頁面查看授權，只要有該子系統任一頁面（slug 為「子系統代碼-頁面識別碼」）即轉為子系統查看
            migrationBuilder.Sql("""
                INSERT INTO scada_role_subsystem_grants (role_id, subsystem_id, action)
                SELECT DISTINCT grant_item.role_id, left(grant_item.resource_id, length(grant_item.resource_id) - 37), 'view'
                FROM scada_role_grants grant_item
                JOIN scada_roles role ON role.id = grant_item.role_id AND NOT role.is_built_in
                WHERE grant_item.resource_type = 'graphic-page' AND grant_item.action = 'view'
                  AND length(grant_item.resource_id) > 37
                  AND substr(grant_item.resource_id, length(grant_item.resource_id) - 36, 1) = '-'
                  AND right(grant_item.resource_id, 36) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                  AND left(grant_item.resource_id, length(grant_item.resource_id) - 37) IN ('hvac', 'power', 'energy', 'lighting', 'intercom', 'ventilation', 'water', 'safety', 'fire', 'parking', 'elevator', 'surveillance', 'access')
                """);

            // 自訂角色：舊的排程與手動控制設備授權逐設備轉為設備例外（資源識別可能是設備或點位所屬的通訊設備）
            migrationBuilder.Sql("""
                CREATE TEMP TABLE migrated_device_grants ON COMMIT DROP AS
                SELECT DISTINCT grant_item.role_id, equipment.id AS equipment_id,
                    CASE
                        WHEN grant_item.resource_type = 'manual-control' AND grant_item.action = 'start' THEN 'controlStart'
                        WHEN grant_item.resource_type = 'manual-control' AND grant_item.action = 'stop' THEN 'controlStop'
                        WHEN grant_item.resource_type = 'manual-control' THEN 'controlSetpoint'
                        WHEN grant_item.action LIKE 'edit-%' THEN 'scheduleTime'
                        WHEN grant_item.action LIKE 'publish-%' OR grant_item.action LIKE 'enable-%'
                            OR grant_item.action LIKE 'disable-%' THEN 'schedulePublish'
                        WHEN grant_item.action LIKE 'delete-%' THEN 'scheduleTargets'
                    END AS action
                FROM scada_role_grants grant_item
                JOIN scada_roles role ON role.id = grant_item.role_id AND NOT role.is_built_in
                JOIN scada_equipment equipment ON equipment.id::text = grant_item.resource_id
                    OR equipment.id IN (
                        SELECT equipment_point.equipment_id FROM scada_equipment_points equipment_point
                        JOIN scada_points point ON point.id = equipment_point.point_id
                        WHERE point.device_id::text = grant_item.resource_id)
                WHERE grant_item.resource_type IN ('manual-control', 'schedule')
                """);
            migrationBuilder.Sql("""
                INSERT INTO scada_role_equipment_exceptions (role_id, equipment_id)
                SELECT DISTINCT role_id, equipment_id FROM migrated_device_grants
                """);
            migrationBuilder.Sql("""
                INSERT INTO scada_role_equipment_exception_actions (role_id, equipment_id, action)
                SELECT DISTINCT role_id, equipment_id, action FROM migrated_device_grants WHERE action IS NOT NULL
                """);

            migrationBuilder.DropTable(
                name: "scada_role_grants");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "scada_role_equipment_exception_actions");

            migrationBuilder.DropTable(
                name: "scada_role_subsystem_grants");

            migrationBuilder.DropTable(
                name: "scada_role_switches");

            migrationBuilder.DropTable(
                name: "scada_role_equipment_exceptions");

            migrationBuilder.CreateTable(
                name: "scada_role_grants",
                columns: table => new
                {
                    role_id = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false, comment: "角色代碼"),
                    resource_type = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false, comment: "資源類型，例如 manual-control"),
                    resource_id = table.Column<string>(type: "character varying(128)", maxLength: 128, nullable: false, comment: "資源識別碼，例如設備 ID"),
                    action = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false, comment: "允許的動作")
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_scada_role_grants", x => new { x.role_id, x.resource_type, x.resource_id, x.action });
                    table.ForeignKey(
                        name: "FK_scada_role_grants_scada_roles_role_id",
                        column: x => x.role_id,
                        principalTable: "scada_roles",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                },
                comment: "角色權限：角色對某資源可執行的動作");
        }
    }
}

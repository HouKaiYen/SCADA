using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace Scada.Server.Database.Migrations
{
    /// <inheritdoc />
    public partial class AlarmGroups : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropPrimaryKey(
                name: "PK_scada_alarm_sources",
                table: "scada_alarm_sources");

            migrationBuilder.AddPrimaryKey(
                name: "PK_scada_alarm_sources",
                table: "scada_alarm_sources",
                columns: new[] { "rule_id", "point_id", "active_value" });

            migrationBuilder.CreateTable(
                name: "scada_alarm_group_revision",
                columns: table => new
                {
                    singleton = table.Column<bool>(type: "boolean", nullable: false, comment: "固定為 true，確保只有一列"),
                    revision = table.Column<int>(type: "integer", nullable: false, comment: "修訂號，儲存時比對以偵測多人同時修改")
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_alarm_group_revision", x => x.singleton);
                    table.CheckConstraint("ck_alarm_group_revision_singleton", "singleton");
                },
                comment: "警報群組清單的版本（單列），整份儲存或成員點位刪除時遞增");

            migrationBuilder.CreateTable(
                name: "scada_alarm_groups",
                columns: table => new
                {
                    rule_id = table.Column<Guid>(type: "uuid", nullable: false, comment: "群組識別碼，同時是判斷此群組的警報規則（名稱、優先級、圖示存於規則）"),
                    category = table.Column<string>(type: "character varying(80)", maxLength: 80, nullable: true, comment: "自由分類，例如火警、故障；未分類為空"),
                    page_id = table.Column<Guid>(type: "uuid", nullable: true, comment: "所在頁面（例如樓層）；未指定或頁面已刪除為空"),
                    position = table.Column<int>(type: "integer", nullable: false, comment: "清單中的順序，由 0 起算")
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_alarm_groups", x => x.rule_id);
                    table.ForeignKey(
                        name: "fk_alarm_groups_page",
                        column: x => x.page_id,
                        principalTable: "site_pages",
                        principalColumn: "id",
                        onDelete: ReferentialAction.SetNull);
                    table.ForeignKey(
                        name: "fk_alarm_groups_rule",
                        column: x => x.rule_id,
                        principalTable: "scada_alarm_rules",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                },
                comment: "警報群組：多個點位警報合併為一則警報");

            migrationBuilder.CreateTable(
                name: "scada_alarm_group_members",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false, comment: "流水號")
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityAlwaysColumn),
                    rule_id = table.Column<Guid>(type: "uuid", nullable: false, comment: "所屬警報群組識別碼"),
                    point_id = table.Column<Guid>(type: "uuid", nullable: false, comment: "成員點位識別碼"),
                    code = table.Column<long>(type: "bigint", nullable: true, comment: "多狀態點位的警報代碼；單一條件為空")
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_alarm_group_members", x => x.id);
                    table.ForeignKey(
                        name: "fk_alarm_group_members_group",
                        column: x => x.rule_id,
                        principalTable: "scada_alarm_groups",
                        principalColumn: "rule_id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "fk_alarm_group_members_point",
                        column: x => x.point_id,
                        principalTable: "scada_points",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                },
                comment: "警報群組成員");

            migrationBuilder.InsertData(
                table: "scada_alarm_group_revision",
                columns: new[] { "singleton", "revision" },
                values: new object[] { true, 0 });

            migrationBuilder.CreateIndex(
                name: "ix_alarm_group_members_rule",
                table: "scada_alarm_group_members",
                column: "rule_id");

            migrationBuilder.CreateIndex(
                name: "ux_alarm_group_members_point",
                table: "scada_alarm_group_members",
                columns: new[] { "point_id", "code" },
                unique: true)
                .Annotation("Npgsql:NullsDistinct", false);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "scada_alarm_group_members");

            migrationBuilder.DropTable(
                name: "scada_alarm_group_revision");

            migrationBuilder.DropTable(
                name: "scada_alarm_groups");

            migrationBuilder.DropPrimaryKey(
                name: "PK_scada_alarm_sources",
                table: "scada_alarm_sources");

            migrationBuilder.AddPrimaryKey(
                name: "PK_scada_alarm_sources",
                table: "scada_alarm_sources",
                columns: new[] { "rule_id", "point_id" });
        }
    }
}

using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Scada.Server.Database.Migrations
{
    /// <inheritdoc />
    public partial class ConfigVersions : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "scada_config_versions",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false, comment: "版本識別碼"),
                    name = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: false, comment: "版本名稱"),
                    note = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: true, comment: "說明；未填為空"),
                    kind = table.Column<string>(type: "character varying(10)", maxLength: 10, nullable: false, comment: "類型：manual 為人工儲存，auto 為退回前自動儲存"),
                    saved_by = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false, comment: "儲存者帳號"),
                    saved_at = table.Column<DateTime>(type: "timestamp with time zone", nullable: false, comment: "儲存時間"),
                    structure = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false, comment: "儲存當時設定資料表的結構版號，與目前不同時不可退回"),
                    content = table.Column<string>(type: "jsonb", nullable: false, comment: "各設定資料表的內容；不含密碼、歷史讀值與事件")
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_config_versions", x => x.id);
                    table.CheckConstraint("ck_config_versions_kind", "kind IN ('manual', 'auto')");
                    table.CheckConstraint("ck_config_versions_name", "length(trim(name)) > 0");
                },
                comment: "工程設定版本：整個案場工程設定在某個時間點的完整內容");

            migrationBuilder.CreateIndex(
                name: "ix_config_versions_saved_at",
                table: "scada_config_versions",
                column: "saved_at");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "scada_config_versions");
        }
    }
}

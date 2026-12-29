using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Scada.Server.Database.Migrations
{
    /// <inheritdoc />
    public partial class EquipmentWithoutPage : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AlterColumn<Guid>(
                name: "page_id",
                table: "scada_equipment",
                type: "uuid",
                nullable: true,
                comment: "所在頁面識別碼：警報文字與預設跳圖使用；不使用頁面的子系統（能源管理）為空",
                oldClrType: typeof(Guid),
                oldType: "uuid",
                oldComment: "所在頁面識別碼：警報文字與預設跳圖使用");

            // 沒有頁面的設備（能源管理）視為同一個頁面桶，同子系統內名稱仍不可重複
            migrationBuilder.Sql("DROP INDEX ux_equipment_name");
            migrationBuilder.Sql("""
                CREATE UNIQUE INDEX ux_equipment_name ON scada_equipment
                    (subsystem_id, coalesce(page_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(name))
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("DROP INDEX ux_equipment_name");
            migrationBuilder.Sql("UPDATE scada_equipment SET page_id = '00000000-0000-0000-0000-000000000000' WHERE page_id IS NULL");
            migrationBuilder.AlterColumn<Guid>(
                name: "page_id",
                table: "scada_equipment",
                type: "uuid",
                nullable: false,
                defaultValue: new Guid("00000000-0000-0000-0000-000000000000"),
                comment: "所在頁面識別碼：警報文字與預設跳圖使用",
                oldClrType: typeof(Guid),
                oldType: "uuid",
                oldNullable: true,
                oldComment: "所在頁面識別碼：警報文字與預設跳圖使用；不使用頁面的子系統（能源管理）為空");

            migrationBuilder.Sql("CREATE UNIQUE INDEX ux_equipment_name ON scada_equipment (subsystem_id, page_id, lower(name))");
        }
    }
}

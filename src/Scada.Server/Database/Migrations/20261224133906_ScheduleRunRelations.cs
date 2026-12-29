using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Scada.Server.Database.Migrations
{
    /// <inheritdoc />
    public partial class ScheduleRunRelations : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropPrimaryKey(
                name: "PK_scada_equipment_schedule_runs",
                table: "scada_equipment_schedule_runs");

            migrationBuilder.AddColumn<Guid>(
                name: "PointId",
                table: "scada_equipment_schedule_runs",
                type: "uuid",
                nullable: true,
                comment: "對象點位識別碼；點位移除後保留，同一時間點仍不重複執行");

            migrationBuilder.AddColumn<string>(
                name: "Kind",
                table: "scada_equipment_schedule_runs",
                type: "character varying(8)",
                maxLength: 8,
                nullable: true,
                comment: "對象種類：control 控制、arming 警報開關");

            // 舊鍵為 managed:{排程}:{點位}[:arming] 或設定檔的排程名稱。設定檔排程已移除、排程已不存在的紀錄刪除。
            // 只控制警報開關的對象沒有後綴，依排程定義判斷種類；同一時間另有 :arming 紀錄者為控制。
            migrationBuilder.Sql("""
                DELETE FROM scada_equipment_schedule_runs AS r
                WHERE r."ScheduleId" !~ '^managed:[0-9a-f]{32}:[0-9a-f]{32}(:arming)?$'
                   OR NOT EXISTS (SELECT 1 FROM scada_managed_schedules AS s
                        WHERE s."Id" = split_part(r."ScheduleId", ':', 2)::uuid);

                UPDATE scada_equipment_schedule_runs AS r
                SET "PointId" = split_part(r."ScheduleId", ':', 3)::uuid,
                    "Kind" = CASE
                        WHEN split_part(r."ScheduleId", ':', 4) = 'arming' THEN 'arming'
                        WHEN NOT EXISTS (SELECT 1 FROM scada_equipment_schedule_runs AS other
                                WHERE other."ScheduleId" = r."ScheduleId" || ':arming' AND other."ScheduledAt" = r."ScheduledAt")
                            AND (SELECT bool_and(COALESCE(t->>'kind' = 'arming' OR t->>'action' IN ('arm', 'disarm'), false))
                                FROM scada_managed_schedules AS s,
                                    jsonb_array_elements(COALESCE(s."Published", s."Draft")->'targets') AS t
                                WHERE s."Id" = split_part(r."ScheduleId", ':', 2)::uuid
                                    AND (t->>'pointId')::uuid = split_part(r."ScheduleId", ':', 3)::uuid)
                            THEN 'arming'
                        ELSE 'control'
                    END;

                ALTER TABLE scada_equipment_schedule_runs
                    ALTER COLUMN "ScheduleId" TYPE uuid USING split_part("ScheduleId", ':', 2)::uuid;
                """);

            migrationBuilder.AlterColumn<Guid>(
                name: "PointId",
                table: "scada_equipment_schedule_runs",
                type: "uuid",
                nullable: false,
                comment: "對象點位識別碼；點位移除後保留，同一時間點仍不重複執行",
                oldClrType: typeof(Guid),
                oldType: "uuid",
                oldNullable: true,
                oldComment: "對象點位識別碼；點位移除後保留，同一時間點仍不重複執行");

            migrationBuilder.AlterColumn<string>(
                name: "Kind",
                table: "scada_equipment_schedule_runs",
                type: "character varying(8)",
                maxLength: 8,
                nullable: false,
                comment: "對象種類：control 控制、arming 警報開關",
                oldClrType: typeof(string),
                oldType: "character varying(8)",
                oldMaxLength: 8,
                oldNullable: true,
                oldComment: "對象種類：control 控制、arming 警報開關");

            migrationBuilder.AddPrimaryKey(
                name: "PK_scada_equipment_schedule_runs",
                table: "scada_equipment_schedule_runs",
                columns: new[] { "ScheduleId", "PointId", "Kind", "ScheduledAt" });

            migrationBuilder.AddCheckConstraint(
                name: "ck_equipment_schedule_runs_kind",
                table: "scada_equipment_schedule_runs",
                sql: "\"Kind\" IN ('control', 'arming')");

            migrationBuilder.AddForeignKey(
                name: "fk_equipment_schedule_runs_schedule",
                table: "scada_equipment_schedule_runs",
                column: "ScheduleId",
                principalTable: "scada_managed_schedules",
                principalColumn: "Id",
                onDelete: ReferentialAction.Cascade);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "fk_equipment_schedule_runs_schedule",
                table: "scada_equipment_schedule_runs");

            migrationBuilder.DropPrimaryKey(
                name: "PK_scada_equipment_schedule_runs",
                table: "scada_equipment_schedule_runs");

            migrationBuilder.DropCheckConstraint(
                name: "ck_equipment_schedule_runs_kind",
                table: "scada_equipment_schedule_runs");

            migrationBuilder.DropColumn(
                name: "PointId",
                table: "scada_equipment_schedule_runs");

            migrationBuilder.DropColumn(
                name: "Kind",
                table: "scada_equipment_schedule_runs");

            migrationBuilder.AlterColumn<string>(
                name: "ScheduleId",
                table: "scada_equipment_schedule_runs",
                type: "text",
                nullable: false,
                comment: "排程識別碼",
                oldClrType: typeof(Guid),
                oldType: "uuid",
                oldComment: "排程識別碼");

            migrationBuilder.AddPrimaryKey(
                name: "PK_scada_equipment_schedule_runs",
                table: "scada_equipment_schedule_runs",
                columns: new[] { "ScheduleId", "ScheduledAt" });
        }
    }
}

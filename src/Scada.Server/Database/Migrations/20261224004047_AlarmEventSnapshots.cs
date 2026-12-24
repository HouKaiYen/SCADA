using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Scada.Server.Database.Migrations
{
    /// <inheritdoc />
    public partial class AlarmEventSnapshots : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "alarm_text",
                table: "scada_alarm_events",
                type: "character varying(160)",
                maxLength: 160,
                nullable: true,
                comment: "警報文字快照：發生當下的警報文字");

            migrationBuilder.AddColumn<Guid>(
                name: "equipment_id",
                table: "scada_alarm_events",
                type: "uuid",
                nullable: true,
                comment: "設備識別碼快照；群組警報為空");

            migrationBuilder.AddColumn<string>(
                name: "equipment_name",
                table: "scada_alarm_events",
                type: "character varying(160)",
                maxLength: 160,
                nullable: true,
                comment: "設備名稱快照");

            migrationBuilder.AddColumn<string>(
                name: "level",
                table: "scada_alarm_events",
                type: "character varying(8)",
                maxLength: 8,
                nullable: true,
                comment: "等級快照（重大、一般、提示）；非點位警報產生的規則沒有等級");

            migrationBuilder.AddColumn<Guid>(
                name: "page_id",
                table: "scada_alarm_events",
                type: "uuid",
                nullable: true,
                comment: "頁面識別碼快照；設備未指定頁面或群組警報為空");

            migrationBuilder.AddColumn<string>(
                name: "page_name",
                table: "scada_alarm_events",
                type: "character varying(64)",
                maxLength: 64,
                nullable: true,
                comment: "頁面名稱快照");

            migrationBuilder.AddColumn<Guid>(
                name: "point_id",
                table: "scada_alarm_events",
                type: "uuid",
                nullable: true,
                comment: "點位識別碼快照；群組警報有多個觸發點位時為空");

            migrationBuilder.AddColumn<string>(
                name: "point_name",
                table: "scada_alarm_events",
                type: "text",
                nullable: true,
                comment: "點位名稱快照");

            migrationBuilder.AddColumn<int>(
                name: "priority",
                table: "scada_alarm_events",
                type: "integer",
                nullable: true,
                comment: "優先級快照：發生當下規則的優先級");

            migrationBuilder.AddColumn<string>(
                name: "state_text",
                table: "scada_alarm_events",
                type: "text",
                nullable: true,
                comment: "狀態快照：觸發時卡片顯示的值（狀態文字、代碼文字，或高於／低於門檻與單位）");

            migrationBuilder.AddColumn<string>(
                name: "subsystem_id",
                table: "scada_alarm_events",
                type: "character varying(80)",
                maxLength: 80,
                nullable: true,
                comment: "子系統代碼快照");

            migrationBuilder.AddColumn<string>(
                name: "subsystem_name",
                table: "scada_alarm_events",
                type: "character varying(80)",
                maxLength: 80,
                nullable: true,
                comment: "子系統名稱快照");

            migrationBuilder.AddColumn<double>(
                name: "trigger_value",
                table: "scada_alarm_events",
                type: "double precision",
                nullable: true,
                comment: "觸發值快照：發生當下的工程值");

            migrationBuilder.CreateIndex(
                name: "IX_scada_alarm_events_equipment_id",
                table: "scada_alarm_events",
                column: "equipment_id");

            migrationBuilder.CreateIndex(
                name: "IX_scada_alarm_events_page_id",
                table: "scada_alarm_events",
                column: "page_id");

            // 舊事件回填：依目前的規則、點位與設備盡力還原發生時的內容，無法判斷的欄位留空（觸發值無從還原）
            migrationBuilder.Sql(@"
UPDATE scada_alarm_events e SET
    alarm_text = src.alarm_text,
    priority = src.priority,
    level = src.level,
    subsystem_id = src.subsystem_id,
    subsystem_name = CASE src.subsystem_id
        WHEN 'hvac' THEN '空調' WHEN 'power' THEN '電力' WHEN 'energy' THEN '能源管理' WHEN 'lighting' THEN '照明'
        WHEN 'intercom' THEN '對講機' WHEN 'ventilation' THEN '送排風' WHEN 'water' THEN '給排水' WHEN 'safety' THEN '安全'
        WHEN 'fire' THEN '消防' WHEN 'parking' THEN '停管' WHEN 'elevator' THEN '電梯' WHEN 'surveillance' THEN '監視'
        WHEN 'access' THEN '門禁' ELSE src.subsystem_id END,
    page_id = src.page_id,
    page_name = src.page_name,
    equipment_id = src.equipment_id,
    equipment_name = src.equipment_name,
    point_id = src.point_id,
    point_name = src.point_name,
    state_text = src.state_text
FROM (
    SELECT e2.id AS event_id, r.name AS alarm_text, r.priority,
        CASE WHEN r.origin_point_id IS NOT NULL THEN CASE r.priority WHEN 1 THEN '重大' WHEN 3 THEN '一般' WHEN 5 THEN '提示' END END AS level,
        COALESCE(q.subsystem_id, r.category) AS subsystem_id,
        pg.id AS page_id, pg.name AS page_name, q.id AS equipment_id, q.name AS equipment_name,
        p.id AS point_id, p.name AS point_name,
        CASE
            WHEN s.condition IN ('above', 'below') AND s.threshold IS NOT NULL THEN
                CASE s.condition WHEN 'above' THEN '高於 ' ELSE '低於 ' END
                || rtrim(rtrim(round(s.threshold::numeric, 3)::text, '0'), '.') || COALESCE(ep.unit, '')
            WHEN st.text IS NOT NULL THEN st.text
            WHEN s.active_value = 0 THEN NULLIF(ep.off_text, '')
            WHEN s.active_value IS NOT NULL THEN NULLIF(ep.on_text, '')
        END AS state_text
    FROM scada_alarm_events e2
    JOIN scada_alarm_rules r ON r.id = e2.rule_id
    LEFT JOIN scada_points p ON p.id = COALESCE(r.origin_point_id,
        CASE WHEN cardinality(e2.triggered_point_ids) = 1 THEN e2.triggered_point_ids[1] END)
    LEFT JOIN scada_equipment_points ep ON ep.point_id = p.id
    LEFT JOIN scada_equipment q ON q.id = ep.equipment_id
    LEFT JOIN site_pages pg ON pg.id = q.page_id
    LEFT JOIN scada_alarm_sources s ON s.rule_id = r.id AND s.point_id = p.id
    LEFT JOIN scada_point_states st ON st.point_id = p.id AND s.condition = 'equals' AND st.code = s.active_value
) src
WHERE e.id = src.event_id;");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_scada_alarm_events_equipment_id",
                table: "scada_alarm_events");

            migrationBuilder.DropIndex(
                name: "IX_scada_alarm_events_page_id",
                table: "scada_alarm_events");

            migrationBuilder.DropColumn(
                name: "alarm_text",
                table: "scada_alarm_events");

            migrationBuilder.DropColumn(
                name: "equipment_id",
                table: "scada_alarm_events");

            migrationBuilder.DropColumn(
                name: "equipment_name",
                table: "scada_alarm_events");

            migrationBuilder.DropColumn(
                name: "level",
                table: "scada_alarm_events");

            migrationBuilder.DropColumn(
                name: "page_id",
                table: "scada_alarm_events");

            migrationBuilder.DropColumn(
                name: "page_name",
                table: "scada_alarm_events");

            migrationBuilder.DropColumn(
                name: "point_id",
                table: "scada_alarm_events");

            migrationBuilder.DropColumn(
                name: "point_name",
                table: "scada_alarm_events");

            migrationBuilder.DropColumn(
                name: "priority",
                table: "scada_alarm_events");

            migrationBuilder.DropColumn(
                name: "state_text",
                table: "scada_alarm_events");

            migrationBuilder.DropColumn(
                name: "subsystem_id",
                table: "scada_alarm_events");

            migrationBuilder.DropColumn(
                name: "subsystem_name",
                table: "scada_alarm_events");

            migrationBuilder.DropColumn(
                name: "trigger_value",
                table: "scada_alarm_events");
        }
    }
}

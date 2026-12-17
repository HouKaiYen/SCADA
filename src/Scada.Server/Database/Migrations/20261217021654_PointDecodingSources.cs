using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Scada.Server.Database.Migrations
{
    /// <inheritdoc />
    public partial class PointDecodingSources : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AlterColumn<string>(
                name: "definition",
                table: "scada_point_decoding",
                type: "jsonb",
                nullable: false,
                comment: "解碼參數（模式、格式、字組順序、位元等）；來源位址另存 scada_point_decoding_sources",
                oldClrType: typeof(string),
                oldType: "jsonb",
                oldComment: "解碼規則內容（模式、來源、格式、位元等）");

            migrationBuilder.CreateTable(
                name: "scada_point_decoding_sources",
                columns: table => new
                {
                    role = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false, comment: "用途：value 數值或位元來源、decimals 小數位來源、multiplier 放大倍率來源"),
                    ordinal = table.Column<int>(type: "integer", nullable: false, comment: "同用途內的順序，0 起算；多暫存器與多位元組合依此排列"),
                    point_id = table.Column<Guid>(type: "uuid", nullable: false, comment: "解碼後的點位識別碼"),
                    source_point_id = table.Column<Guid>(type: "uuid", nullable: false, comment: "來源原始點位識別碼（通訊位址）")
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_point_decoding_sources", x => new { x.point_id, x.role, x.ordinal });
                    table.CheckConstraint("ck_point_decoding_sources_ordinal", "ordinal >= 0 AND (role = 'value' OR ordinal = 0)");
                    table.CheckConstraint("ck_point_decoding_sources_role", "role IN ('value', 'decimals', 'multiplier')");
                    table.ForeignKey(
                        name: "fk_point_decoding_sources_decoding",
                        column: x => x.point_id,
                        principalTable: "scada_point_decoding",
                        principalColumn: "point_id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "fk_point_decoding_sources_source_point",
                        column: x => x.source_point_id,
                        principalTable: "scada_points",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                },
                comment: "解碼規則讀取的來源位址；被引用的位址不可刪除");

            migrationBuilder.CreateIndex(
                name: "ix_point_decoding_sources_source_point",
                table: "scada_point_decoding_sources",
                column: "source_point_id");

            // 既有規則的來源由 JSON 搬入資料表，並自 JSON 移除
            migrationBuilder.Sql("""
                INSERT INTO scada_point_decoding_sources (point_id, role, ordinal, source_point_id)
                SELECT d.point_id, 'value', s.ordinality - 1, s.value::uuid
                FROM scada_point_decoding d
                CROSS JOIN LATERAL jsonb_array_elements_text(d.definition -> 'sources') WITH ORDINALITY AS s(value, ordinality)
                UNION ALL
                SELECT point_id, 'decimals', 0, (definition ->> 'decimalPlacesSource')::uuid
                FROM scada_point_decoding WHERE jsonb_typeof(definition -> 'decimalPlacesSource') = 'string'
                UNION ALL
                SELECT point_id, 'multiplier', 0, (definition ->> 'multiplierSource')::uuid
                FROM scada_point_decoding WHERE jsonb_typeof(definition -> 'multiplierSource') = 'string';
                UPDATE scada_point_decoding
                SET definition = definition - 'sources' - 'decimalPlacesSource' - 'multiplierSource';
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // 來源由資料表搬回 JSON
            migrationBuilder.Sql("""
                UPDATE scada_point_decoding d SET definition = d.definition
                    || jsonb_build_object('sources', coalesce((SELECT jsonb_agg(s.source_point_id ORDER BY s.ordinal)
                        FROM scada_point_decoding_sources s WHERE s.point_id = d.point_id AND s.role = 'value'), '[]'::jsonb))
                    || jsonb_build_object('decimalPlacesSource', (SELECT s.source_point_id
                        FROM scada_point_decoding_sources s WHERE s.point_id = d.point_id AND s.role = 'decimals'))
                    || jsonb_build_object('multiplierSource', (SELECT s.source_point_id
                        FROM scada_point_decoding_sources s WHERE s.point_id = d.point_id AND s.role = 'multiplier'));
                """);

            migrationBuilder.DropTable(
                name: "scada_point_decoding_sources");

            migrationBuilder.AlterColumn<string>(
                name: "definition",
                table: "scada_point_decoding",
                type: "jsonb",
                nullable: false,
                comment: "解碼規則內容（模式、來源、格式、位元等）",
                oldClrType: typeof(string),
                oldType: "jsonb",
                oldComment: "解碼參數（模式、格式、字組順序、位元等）；來源位址另存 scada_point_decoding_sources");
        }
    }
}

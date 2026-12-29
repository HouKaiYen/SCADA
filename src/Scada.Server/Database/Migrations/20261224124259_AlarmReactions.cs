using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

#pragma warning disable CA1814 // Prefer jagged arrays over multidimensional

namespace Scada.Server.Database.Migrations
{
    /// <inheritdoc />
    public partial class AlarmReactions : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "alarm_reaction_revision",
                columns: table => new
                {
                    singleton = table.Column<bool>(type: "boolean", nullable: false, comment: "固定為 true，確保只有一列"),
                    revision = table.Column<int>(type: "integer", nullable: false, comment: "修訂號，儲存時比對以偵測多人同時修改")
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_alarm_reaction_revision", x => x.singleton);
                    table.CheckConstraint("ck_alarm_reaction_revision_singleton", "singleton");
                },
                comment: "警報反應設定的版本（單列），整份儲存時遞增");

            migrationBuilder.CreateTable(
                name: "alarm_reactions",
                columns: table => new
                {
                    level = table.Column<string>(type: "character varying(8)", maxLength: 8, nullable: false, comment: "警報等級：重大、一般、提示；未分級比照一般"),
                    popup = table.Column<bool>(type: "boolean", nullable: false, comment: "是否閃爍畫面並顯示通知"),
                    sound = table.Column<string>(type: "character varying(8)", maxLength: 8, nullable: false, comment: "聲音：none 無、once 響一聲、repeat 持續響到確認"),
                    jump = table.Column<bool>(type: "boolean", nullable: false, comment: "是否自動切到設備所在的圖控")
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_alarm_reactions", x => x.level);
                    table.CheckConstraint("ck_alarm_reactions_level", "level IN ('重大', '一般', '提示')");
                    table.CheckConstraint("ck_alarm_reactions_sound", "sound IN ('none', 'once', 'repeat')");
                },
                comment: "各警報等級發生時監控畫面的反應，全案場共用，固定三列");

            migrationBuilder.InsertData(
                table: "alarm_reaction_revision",
                columns: new[] { "singleton", "revision" },
                values: new object[] { true, 0 });

            migrationBuilder.InsertData(
                table: "alarm_reactions",
                columns: new[] { "level", "jump", "popup", "sound" },
                values: new object[,]
                {
                    { "一般", false, true, "once" },
                    { "重大", true, true, "repeat" },
                    { "提示", false, false, "none" }
                });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "alarm_reaction_revision");

            migrationBuilder.DropTable(
                name: "alarm_reactions");
        }
    }
}

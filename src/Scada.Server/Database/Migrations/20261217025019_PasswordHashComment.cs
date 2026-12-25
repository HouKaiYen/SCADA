using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Scada.Server.Database.Migrations
{
    /// <inheritdoc />
    public partial class PasswordHashComment : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AlterColumn<string>(
                name: "password_hash",
                table: "scada_accounts",
                type: "text",
                nullable: false,
                comment: "密碼雜湊值：PBKDF2-SHA512，同一串內含格式版本、計算次數與每筆隨機鹽，不存明碼",
                oldClrType: typeof(string),
                oldType: "text",
                oldComment: "密碼雜湊值（不存明碼）");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AlterColumn<string>(
                name: "password_hash",
                table: "scada_accounts",
                type: "text",
                nullable: false,
                comment: "密碼雜湊值（不存明碼）",
                oldClrType: typeof(string),
                oldType: "text",
                oldComment: "密碼雜湊值：PBKDF2-SHA512，同一串內含格式版本、計算次數與每筆隨機鹽，不存明碼");
        }
    }
}

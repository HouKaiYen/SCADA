using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Scada.Server.Database.Migrations
{
    /// <inheritdoc />
    public partial class EngineerOwnsAdministration : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // 管理員改為受限角色：既有管理員帳號（含初始帳號 admin）遷移為工程人員，保留原有全部能力
            migrationBuilder.Sql("UPDATE scada_accounts SET role = 'engineer' WHERE role = 'administrator'");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // 無法分辨哪些工程人員原為管理員，不還原帳號角色
        }
    }
}

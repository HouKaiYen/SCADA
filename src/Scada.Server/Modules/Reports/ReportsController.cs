using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Api;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Accounts.Roles;

namespace Scada.Server.Modules.Reports;

[Controller]
[Route("api/reports")]
[Authorize]
internal sealed class ReportsController(ReportService reports, RoleAccess access) : ControllerBase
{
    /// <summary>
    /// 日報、月報或年報的內容，只含可查看的子系統；period 為 day、month 或 year，date 為期間內任一天。
    /// include 為要納入的項目（usage、values、alarms、equipment），省略代表全部。
    /// </summary>
    [HttpGet("{period}/{date}")]
    [AllowViewing]
    [ProducesResponseType<ReportView>(StatusCodes.Status200OK)]
    public async Task<IResult> ReadAsync([FromRoute] string period, [FromRoute] DateOnly date,
        [FromQuery] string[]? include, CancellationToken cancellationToken)
    {
        return await reports.ReadAsync(period, date, include ?? [],
            await access.VisibleSubsystemsAsync(User, cancellationToken), cancellationToken).ToHttpAsync();
    }
}

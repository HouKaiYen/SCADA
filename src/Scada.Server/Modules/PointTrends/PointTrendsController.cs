using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Api;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Accounts.Roles;

namespace Scada.Server.Modules.PointTrends;

[Controller]
[Route("api/points/{pointId:guid}/trend")]
[Authorize]
internal sealed class PointTrendsController(PointTrendService trends, RoleAccess access) : ControllerBase
{
    /// <summary>一天（每 5 分鐘）、一個月（每小時）或一年（每天）的平均與最低到最高；date 為期間內任一案場日期。</summary>
    [HttpGet]
    [AllowViewing]
    [ProducesResponseType<PointTrend>(StatusCodes.Status200OK)]
    public async Task<IResult> ReadAsync([FromRoute] Guid pointId, [FromQuery] string period, [FromQuery] DateOnly date,
        CancellationToken cancellationToken)
    {
        return await access.CanViewPointAsync(User, pointId, cancellationToken)
            ? await trends.ReadAsync(pointId, period, date, cancellationToken).ToHttpAsync()
            : Results.Forbid();
    }
}

using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Api;
using Scada.Server.Modules.Accounts;

namespace Scada.Server.Modules.PointTrends;

[Controller]
[Authorize]
internal sealed class PointTrendController(PointTrendReader trends, RecordedPointReader recorded,
    RoleAccess access) : ControllerBase
{
    /// <summary>一天（每 5 分鐘）、一個月（每小時）或一年（每天）的平均與最低到最高；date 為期間內任一案場日期。</summary>
    [HttpGet("api/points/{pointId:guid}/trend")]
    [AllowViewing]
    [ProducesResponseType<PointTrend>(StatusCodes.Status200OK)]
    public async Task<IResult> ReadAsync([FromRoute] Guid pointId, [FromQuery] string period, [FromQuery] DateOnly date,
        CancellationToken cancellationToken)
    {
        return await access.CanViewPointAsync(User, pointId, cancellationToken)
            ? await trends.ReadAsync(pointId, period, date, cancellationToken).ToHttpAsync()
            : Results.Forbid();
    }

    /// <summary>可查詢歷史的數值點位，只列出帳號可查看的子系統。</summary>
    [HttpGet("api/recorded-points")]
    [Tags("Acquisition")]
    [AllowViewing]
    [ProducesResponseType<IReadOnlyList<RecordedPoint>>(StatusCodes.Status200OK)]
    public async Task<IResult> RecordedAsync(CancellationToken cancellationToken)
    {
        return Results.Ok(await recorded.ListAsync(await access.VisibleSubsystemsAsync(User, cancellationToken), cancellationToken));
    }
}

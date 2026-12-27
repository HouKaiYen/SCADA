using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Api;
using Scada.Server.Modules.Accounts;

namespace Scada.Server.Modules.Points;

/// <summary>單一點位的最新讀值與保存的歷史。</summary>
[Controller]
[Route("api/points/{pointId:guid}")]
[Tags("Acquisition")]
[Authorize]
internal sealed class PointReadingsController(PointReadingsService readings, RoleAccess access) : ControllerBase
{
    [HttpGet("latest")]
    public async Task<IResult> LatestAsync([FromRoute] Guid pointId, CancellationToken cancellationToken)
    {
        return await access.CanViewPointAsync(User, pointId, cancellationToken)
            ? await readings.LatestAsync(pointId, cancellationToken).ToHttpAsync()
            : Results.Forbid();
    }

    /// <summary>點位保存的歷史，由舊到新；超過 limit 時取最新的幾筆，以最舊一筆的時間作為 before 接續載入。</summary>
    [HttpGet("history")]
    [AllowViewing]
    [ProducesResponseType<PointHistorySample[]>(StatusCodes.Status200OK)]
    public async Task<IResult> HistoryAsync([FromRoute] Guid pointId, [FromQuery] DateTimeOffset? from,
        [FromQuery] DateTimeOffset? to, [FromQuery] DateTimeOffset? before, [FromQuery] int? limit, CancellationToken cancellationToken)
    {
        return await access.CanViewPointAsync(User, pointId, cancellationToken)
            ? await readings.HistoryAsync(pointId, from, to, before, limit, cancellationToken).ToHttpAsync()
            : Results.Forbid();
    }
}

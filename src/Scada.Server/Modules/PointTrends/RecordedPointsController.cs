using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Api;
using Scada.Server.Modules.Accounts;

namespace Scada.Server.Modules.PointTrends;

[Controller]
[Route("api/recorded-points")]
[Tags("Acquisition")]
[Authorize]
internal sealed class RecordedPointsController(RecordedPoints recorded, RoleAccess access) : ControllerBase
{
    /// <summary>可查詢歷史的數值點位，只列出帳號可查看的子系統。</summary>
    [HttpGet]
    [AllowViewing]
    [ProducesResponseType<IReadOnlyList<RecordedPoint>>(StatusCodes.Status200OK)]
    public async Task<IResult> RecordedAsync(CancellationToken cancellationToken)
    {
        return Results.Ok(await recorded.ListAsync(await access.VisibleSubsystemsAsync(User, cancellationToken), cancellationToken));
    }
}

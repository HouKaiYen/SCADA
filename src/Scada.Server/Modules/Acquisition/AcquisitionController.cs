using Scada.Server.Modules.Acquisition.History;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Accounts.Roles;
using Scada.Server.Api;

namespace Scada.Server.Modules.Acquisition;

[Controller]
[Route("api")]
[Authorize]
internal sealed class AcquisitionController(AcquisitionService acquisition, RecordedPoints recorded, RoleAccess access)
    : ControllerBase
{
    /// <summary>可查詢歷史的數值點位，只列出帳號可查看的子系統。</summary>
    [HttpGet("recorded-points")]
    [AllowViewing]
    [ProducesResponseType<IReadOnlyList<RecordedPoint>>(StatusCodes.Status200OK)]
    public async Task<IResult> RecordedAsync(CancellationToken cancellationToken)
    {
        return Results.Ok(await recorded.ListAsync(await access.VisibleSubsystemsAsync(User, cancellationToken), cancellationToken));
    }

    [HttpGet("points/{pointId:guid}/latest")]
    public async Task<IResult> LatestAsync([FromRoute] Guid pointId, CancellationToken cancellationToken)
    {
        return await access.CanViewPointAsync(User, pointId, cancellationToken)
            ? await acquisition.LatestAsync(pointId, cancellationToken).ToHttpAsync()
            : Results.Forbid();
    }

    /// <summary>點位保存的歷史，由舊到新；超過 limit 時取最新的幾筆，以最舊一筆的時間作為 before 接續載入。</summary>
    [HttpGet("points/{pointId:guid}/history")]
    [AllowViewing]
    [ProducesResponseType<PointHistorySample[]>(StatusCodes.Status200OK)]
    public async Task<IResult> HistoryAsync([FromRoute] Guid pointId, [FromQuery] DateTimeOffset? from,
        [FromQuery] DateTimeOffset? to, [FromQuery] DateTimeOffset? before, [FromQuery] int? limit, CancellationToken cancellationToken)
    {
        return await access.CanViewPointAsync(User, pointId, cancellationToken)
            ? await acquisition.HistoryAsync(pointId, from, to, before, limit, cancellationToken).ToHttpAsync()
            : Results.Forbid();
    }

    [HttpPut("simulator/{address}")]
    [Authorize(Roles = AccountsModule.Engineer)]
    public Task<IResult> SetSimulatorReadingAsync([FromRoute] string address, [FromBody] AcquisitionService.SimulatorReading reading,
        CancellationToken cancellationToken)
    {
        return acquisition.SetSimulatorReading(address, reading, cancellationToken).ToHttpAsync();
    }
}

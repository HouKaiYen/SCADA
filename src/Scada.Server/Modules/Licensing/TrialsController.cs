using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Audit;

namespace Scada.Server.Modules.Licensing;

/// <summary>
/// 試用結束後再次啟用：任何角色的有效登入都可使用；不標示訪客與僅供查看，未登入與到期的畫面一律拒絕。
/// </summary>
[Controller]
[Route("api/trials")]
[Authorize]
internal sealed class TrialsController(LicenseWorker license) : ControllerBase
{
    [HttpPost]
    [ProducesResponseType<RunStatusController.RunStatusView>(StatusCodes.Status201Created)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    [AuditedOperation("licensing.trial-renew", "offline-license")]
    public async Task<IResult> RenewAsync(CancellationToken token)
    {
        if (!await license.RenewTrialAsync(token))
        {
            return Results.Problem("試用尚未結束，或目前的授權足夠，不需要再次啟用試用。", statusCode: StatusCodes.Status409Conflict);
        }

        return Results.Json(RunStatusController.View(license, User.IsInRole(AccountsModule.Engineer)),
            statusCode: StatusCodes.Status201Created);
    }
}

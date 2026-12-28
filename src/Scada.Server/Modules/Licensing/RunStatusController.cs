using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Modules.Accounts;

namespace Scada.Server.Modules.Licensing;

/// <summary>全站提醒用的執行狀態；所有登入者可讀，不含授權內容。</summary>
[Controller]
[Route("api/run-status")]
[Authorize]
internal sealed class RunStatusController(LicenseWorker license) : ControllerBase
{
    /// <summary>
    /// running 為 false 表示試用已結束、監控與控制停止；trialSeconds 與 graceSeconds 分別為試用與
    /// 授權隨身碟移除後的剩餘秒數，不適用時為 null；expiresOn 只提供給工程人員。
    /// </summary>
    internal sealed record RunStatusView(bool Running, int? TrialSeconds, int? GraceSeconds, DateOnly? ExpiresOn);

    [HttpGet]
    [AllowViewing]
    [ProducesResponseType<RunStatusView>(StatusCodes.Status200OK)]
    public IResult Read()
    {
        return Results.Ok(View(license, User.IsInRole(AccountsModule.Engineer)));
    }

    internal static RunStatusView View(LicenseWorker license, bool engineer)
    {
        LicenseState state = license.Current;
        return new(license.Allowed,
            state.IsTrial ? (int?)license.Trial.Left?.TotalSeconds : null,
            state is { IsTrial: false, DrivePresent: false } ? (int)state.GraceLeft.TotalSeconds : null,
            engineer ? state.Grant?.ExpiresOn : null);
    }
}

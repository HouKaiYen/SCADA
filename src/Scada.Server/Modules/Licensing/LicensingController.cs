using Scada.Server.Modules.Licensing.LicenseFiles;
using Scada.Server.Modules.Licensing.UsbDrives;
using System.Text.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Api;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Audit;

namespace Scada.Server.Modules.Licensing;

[Controller]
[Route("api/licensing")]
[Authorize(Roles = AccountsModule.Engineer)]
internal sealed class LicensingController(LicenseWorker license) : ControllerBase
{
    /// <summary>
    /// 授權狀態；pointLimit 為 null 表示沒有有效授權，graceSeconds 為隨身碟移除後的剩餘秒數；
    /// trial 為試用模式，trialSeconds 為試用剩餘秒數（不限制時為 null）。
    /// </summary>
    internal sealed record LicenseStatusView(int UsedPoints, int? PointLimit, DateTimeOffset? IssuedAt, DateOnly? ExpiresOn, bool Expired,
        string? DriveId, bool DrivePresent, int GraceSeconds, bool ForeignLicense, IReadOnlyList<UsbDrive> Drives,
        bool Trial, int? TrialSeconds);

    /// <summary>申請檔：只含格式版本與隨身碟識別碼。</summary>
    [HttpGet("request")]
    [AuditedOperation("licensing.read", "offline-license", DeniedOnly = true)]
    public async Task<IResult> RequestLicenseAsync([FromQuery] string driveId, CancellationToken token)
    {
        LicenseState state = await license.RefreshAsync(token);
        return state.Drives.Any(drive => drive.Id == driveId)
            ? Results.File(JsonSerializer.SerializeToUtf8Bytes(new { version = 2, driveId }),
                "application/json", "scada-license-request.json")
            : Results.NotFound();
    }

    [HttpGet("status")]
    [ProducesResponseType<LicenseStatusView>(StatusCodes.Status200OK)]
    [AuditedOperation("licensing.read", "offline-license", DeniedOnly = true)]
    public async Task<IResult> StatusAsync(CancellationToken token)
    {
        return Results.Ok(View(await license.RefreshAsync(token)));
    }

    [HttpPut("license")]
    [ProducesResponseType<LicenseStatusView>(StatusCodes.Status200OK)]
    [AuditedOperation("licensing.import", "offline-license")]
    public async Task<IResult> ImportAsync([FromBody] LicenseDocument document, CancellationToken token)
    {
        if (!license.IsConfigured)
        {
            return Results.Problem("這個版本沒有授權驗證公鑰，無法匯入授權檔。", statusCode: 503);
        }

        OperationResult result = await license.ImportAsync(document, token);
        return result.Data is LicenseState state ? Results.Ok(View(state)) : await Task.FromResult(result).ToHttpAsync();
    }

    private LicenseStatusView View(LicenseState state) => new(state.UsedPoints, state.Grant?.PointLimit, state.Grant?.IssuedAt,
        state.Grant?.ExpiresOn, state.Expired, state.Grant?.DriveId, state.DrivePresent,
        (int)state.GraceLeft.TotalSeconds, state.ForeignLicense, state.Drives,
        state.IsTrial, state.IsTrial ? (int?)license.Trial.Left?.TotalSeconds : null);
}

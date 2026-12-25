using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using System.Text.Json;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Audit;

namespace Scada.Server.Modules.Licensing;

[Controller]
[Route("api/licensing")]
[Authorize(Roles = AccountsModule.Engineer)]
internal sealed class LicensingController(IHostIdentity hostIdentity, LicensingService licensing) : ControllerBase
{
    [HttpGet("request")]
    [AuditedOperation("licensing.read", "offline-license", DeniedOnly = true)]
    public IResult RequestLicense()
    {
        return Results.File(
            JsonSerializer.SerializeToUtf8Bytes(new { version = 1, hostId = hostIdentity.GetHostId() }),
            "application/json", "scada-license-request.json");
    }

    [HttpGet("status")]
    [AuditedOperation("licensing.read", "offline-license", DeniedOnly = true)]
    public async Task<IResult> StatusAsync(CancellationToken cancellationToken)
    {
        OfflineLicense.Grant? grant = await licensing.StatusAsync(cancellationToken);
        return grant is null ? Results.Ok(new { active = false }) : Results.Ok(grant);
    }

    [HttpPut("license")]
    [AuditedOperation("licensing.import", "offline-license")]
    public async Task<IResult> ImportAsync([FromBody] OfflineLicense.Document document, CancellationToken cancellationToken)
    {
        if (!licensing.IsConfigured)
        {
            return Results.Problem("The SCADA license verification key is not configured.", statusCode: 503);
        }

        OfflineLicense.Grant? grant = await licensing.ImportAsync(document, cancellationToken);
        return grant is null ? Results.BadRequest(new { error = "Invalid license signature, contents, or host." }) : Results.Ok(grant);
    }
}

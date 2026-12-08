using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Modules.Accounts;

namespace Scada.Server.Modules.Audit;

[Controller]
[Route("api/audit")]
[Authorize(Roles = AccountsModule.Administrator)]
internal sealed class AuditController(AuditQueries queries) : ControllerBase
{
    [HttpGet]
    public async Task<IResult> ListAsync([FromQuery] int? limit, CancellationToken token)
    {
        return limit is < 1 or > 200 ? Results.BadRequest() : Results.Ok(await queries.ListAsync(limit ?? 50, token));
    }
}

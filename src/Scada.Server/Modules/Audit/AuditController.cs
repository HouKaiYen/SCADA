using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Modules.Accounts;

namespace Scada.Server.Modules.Audit;

[Controller]
[Route("api/audit")]
[Authorize(Roles = AccountsModule.Engineer)]
internal sealed class AuditController(AuditStore queries) : ControllerBase
{
    [HttpGet]
    public async Task<IResult> ListAsync([FromQuery] int? limit, [FromQuery] DateTimeOffset? from, [FromQuery] DateTimeOffset? to,
        [FromQuery] string? actor, [FromQuery] string? operation, [FromQuery] string? category, CancellationToken token)
    {
        AuditStore.Category? parsedCategory = null;
        if (!string.IsNullOrEmpty(category))
        {
            if (!AuditStore.TryParseCategory(category, out AuditStore.Category parsed))
            {
                return Results.BadRequest();
            }

            parsedCategory = parsed;
        }

        if (limit is < 1 or > 200 || (from is not null && to is not null && from >= to))
        {
            return Results.BadRequest();
        }

        AuditStore.Filter filter = new(from, to, string.IsNullOrEmpty(actor) ? null : actor, string.IsNullOrEmpty(operation) ? null : operation, parsedCategory);
        return Results.Ok(await queries.ListAsync(limit ?? 50, filter, token));
    }
}

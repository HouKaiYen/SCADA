using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Api;
using Scada.Server.Modules.Accounts;

namespace Scada.Server.Modules.Points;

[Controller]
[Route("api/points/{id:guid}/references")]
[Authorize(Policy = AccountsModule.Import)]
internal sealed class PointReferencesController(PointReferenceQueries queries) : ControllerBase
{
    [HttpGet]
    public Task<IResult> GetAsync([FromRoute] Guid id, CancellationToken token)
    {
        return queries.ReadAsync(id, User, token).ToHttpAsync();
    }
}

using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Scada.Server.Modules.Accounts.Roles;

[Controller]
[Route("api/capabilities")]
[Authorize]
internal sealed class CapabilitiesController(RoleAccess access) : ControllerBase
{
    [HttpGet]
    [AllowViewing]
    public async Task<IResult> GetAsync(CancellationToken token)
    {
        return Results.Ok(await access.CapabilitiesAsync(User, token));
    }
}

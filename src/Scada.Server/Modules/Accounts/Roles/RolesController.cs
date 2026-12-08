using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Api;
using Scada.Server.Modules.Audit;

namespace Scada.Server.Modules.Accounts.Roles;

[Controller]
[Route("api/auth/roles")]
[Authorize(Roles = AccountsModule.Administrator)]
internal sealed class RolesController(RoleManagement roles) : ControllerBase
{
    [HttpGet]
    public Task<IResult> ListAsync(CancellationToken token)
    {
        return roles.ListAsync(token).ToHttpAsync();
    }

    [HttpPut("{id}")]
    [AuditedOperation("role.save", "roles")]
    public Task<IResult> SaveAsync([FromRoute] string id, [FromBody] RoleManagement.RoleInput input, CancellationToken token)
    {
        return roles.SaveAsync(id, input, token).ToHttpAsync();
    }

    [HttpPut("/api/auth/accounts/{username}/role")]
    [AuditedOperation("role.assign", "local-accounts")]
    public Task<IResult> AssignAsync([FromRoute] string username, [FromBody] Assignment input, CancellationToken token)
    {
        return roles.AssignAsync(username, input.RoleId, token).ToHttpAsync();
    }

    internal sealed record Assignment(string? RoleId);
}

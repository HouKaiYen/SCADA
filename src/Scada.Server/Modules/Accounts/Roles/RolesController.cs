using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Api;
using Scada.Server.Modules.Audit;

namespace Scada.Server.Modules.Accounts.Roles;

[Controller]
[Route("api/auth/roles")]
[Authorize(Roles = AccountsModule.Engineer)]
internal sealed class RolesController(RoleService roles) : ControllerBase
{
    [HttpGet]
    public Task<IResult> ListAsync(CancellationToken token)
    {
        return roles.ListAsync(token).ToHttpAsync();
    }

    [HttpPut("{id}")]
    [AuditedOperation("role.save", "roles")]
    public Task<IResult> SaveAsync([FromRoute] string id, [FromBody] RoleService.RoleInput input, CancellationToken token)
    {
        return roles.SaveAsync(id, input, token).ToHttpAsync();
    }

    [HttpDelete("{id}")]
    [AuditedOperation("role.delete", "roles")]
    public Task<IResult> DeleteAsync([FromRoute] string id, CancellationToken token)
    {
        return roles.DeleteAsync(id, token).ToHttpAsync();
    }

    [HttpPut("/api/auth/accounts/{username}/role")]
    [AuditedOperation("role.assign", "local-accounts")]
    public Task<IResult> AssignAsync([FromRoute] string username, [FromBody] Assignment input, CancellationToken token)
    {
        return roles.AssignAsync(username, input.RoleId, token).ToHttpAsync();
    }

    internal sealed record Assignment(string? RoleId);
}

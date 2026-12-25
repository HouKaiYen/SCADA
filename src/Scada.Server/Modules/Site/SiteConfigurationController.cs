using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Api;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Accounts.Roles;
using Scada.Server.Modules.Accounts.Visitors;
using Scada.Server.Modules.Audit;

namespace Scada.Server.Modules.Site;

[Controller]
[Route("api/site/configuration")]
internal sealed class SiteConfigurationController(SiteConfigurationService configuration, RoleAccess access)
    : ControllerBase
{
    [HttpGet]
    [AllowViewing]
    [AllowVisitor]
    [Authorize]
    public async Task<IResult> GetAsync(CancellationToken token)
    {
        return await configuration.GetAsync(await access.VisibleSubsystemsAsync(User, token),
            VisitorPrincipal.Is(User), token).ToHttpAsync();
    }

    internal sealed record NameInput(string? Name);

    /// <summary>變更案場名稱；空白代表清除。</summary>
    [HttpPut("name")]
    [Authorize(Policy = AccountsModule.Import)]
    [AuditedOperation("site.name.save", "site-name")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public Task<IResult> SaveNameAsync([FromBody] NameInput input, CancellationToken token)
    {
        return configuration.SaveNameAsync(input.Name, token).ToHttpAsync();
    }

    [HttpPut]
    [Authorize(Policy = AccountsModule.Import)]
    [AuditedOperation("site.configuration.save", "site-configuration")]
    public Task<IResult> SaveAsync([FromBody] SiteConfigurationService.Edit input, CancellationToken token)
    {
        return configuration.SaveAsync(input, token).ToHttpAsync();
    }
}

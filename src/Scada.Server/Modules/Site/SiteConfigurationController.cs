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
        return await configuration.GetAsync(
            VisitorPrincipal.Is(User) ? await access.VisibleSubsystemsAsync(User, token) : null, token).ToHttpAsync();
    }

    [HttpPut]
    [Authorize(Policy = AccountsModule.Import)]
    [AuditedOperation("site.configuration.save", "site-configuration")]
    public Task<IResult> SaveAsync([FromBody] SiteConfigurationService.Edit input, CancellationToken token)
    {
        return configuration.SaveAsync(input, token).ToHttpAsync();
    }
}

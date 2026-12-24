using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Api;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Audit;

namespace Scada.Server.Modules.Site;

[Controller]
[Route("api/site/configuration")]
internal sealed class SiteConfigurationController(SiteConfigurationService configuration) : ControllerBase
{
    [HttpGet]
    [AllowViewing]
    [Authorize]
    public Task<IResult> GetAsync(CancellationToken token)
    {
        return configuration.GetAsync(token).ToHttpAsync();
    }

    [HttpPut]
    [Authorize(Policy = AccountsModule.Import)]
    [AuditedOperation("site.configuration.save", "site-configuration")]
    public Task<IResult> SaveAsync([FromBody] SiteConfigurationService.Edit input, CancellationToken token)
    {
        return configuration.SaveAsync(input, token).ToHttpAsync();
    }
}

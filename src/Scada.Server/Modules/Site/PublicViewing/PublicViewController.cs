using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Api;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Audit;

namespace Scada.Server.Modules.Site.PublicViewing;

/// <summary>免登入查看設定；讀寫都限工程人員。</summary>
[Controller]
[Route("api/site/public-view")]
[Authorize(Policy = AccountsModule.Import)]
internal sealed class PublicViewController(PublicViewService publicView) : ControllerBase
{
    [HttpGet]
    public Task<IResult> GetAsync(CancellationToken token)
    {
        return publicView.GetAsync(token).ToHttpAsync();
    }

    [HttpPut]
    [AuditedOperation("site.public-view.save", "site-public-view")]
    public Task<IResult> SaveAsync([FromBody] PublicViewService.Edit input, CancellationToken token)
    {
        return publicView.SaveAsync(input, token).ToHttpAsync();
    }
}

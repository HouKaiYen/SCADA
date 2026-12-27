using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Api;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Accounts.Roles;

namespace Scada.Server.Modules.Energy.Usage;

/// <summary>目前登入帳號自己的比較對象與總表；屬個人偏好，不開放訪客、不記稽核。</summary>
[Controller]
[Authorize]
[Route("api/meter-comparisons/{kind}")]
internal sealed class MeterComparisonController(MeterComparisonService comparisons, RoleAccess access)
    : EnergyViewController(access)
{
    [HttpGet]
    [AllowViewing]
    public Task<IResult> GetAsync([FromRoute] string kind, CancellationToken token)
    {
        return ViewAsync(() => comparisons.GetAsync(User.Identity!.Name!, kind, token).ToHttpAsync(), token);
    }

    [HttpPut]
    public Task<IResult> SaveAsync([FromRoute] string kind, [FromBody] MeterComparisonValue input, CancellationToken token)
    {
        return ViewAsync(() => comparisons.SaveAsync(User.Identity!.Name!, kind, input, token).ToHttpAsync(), token);
    }
}

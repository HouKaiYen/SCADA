using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Api;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Accounts.Roles;
using Scada.Server.Modules.Audit;

namespace Scada.Server.Modules.Cameras;

/// <summary>攝影機設定；讀取要有監視的「查看」授權，來源與憑證只給工程人員。</summary>
[Controller]
[Authorize]
[Route("api/cameras")]
internal sealed class CameraController(CameraService cameras, RoleAccess access, IAuthorizationService authorization)
    : ControllerBase
{
    private const string Subsystem = "surveillance";

    [HttpGet]
    [AllowViewing]
    public async Task<IResult> ListAsync([FromQuery] Guid pageId, CancellationToken token)
    {
        return await access.CanOnSubsystemAsync(User, Subsystem, RoleActions.View, token)
            ? Results.Ok(await cameras.ListAsync(pageId,
                (await authorization.AuthorizeAsync(User, AccountsModule.Import)).Succeeded, token))
            : Results.StatusCode(StatusCodes.Status403Forbidden);
    }

    [HttpPut("{id:guid}")]
    [Authorize(Policy = AccountsModule.Import)]
    [AuditedOperation("camera.save")]
    public Task<IResult> SaveAsync([FromRoute] Guid id, [FromBody] CameraInput input, CancellationToken token)
    {
        return cameras.SaveAsync(id, input, token).ToHttpAsync();
    }

    [HttpDelete("{id:guid}")]
    [Authorize(Policy = AccountsModule.Import)]
    [AuditedOperation("camera.delete")]
    public Task<IResult> DeleteAsync([FromRoute] Guid id, [FromQuery] int revision, CancellationToken token)
    {
        return cameras.DeleteAsync(id, revision, token).ToHttpAsync();
    }
}

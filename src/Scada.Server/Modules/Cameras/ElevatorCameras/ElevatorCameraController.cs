using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Api;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Accounts.Roles;
using Scada.Server.Modules.Audit;

namespace Scada.Server.Modules.Cameras.ElevatorCameras;

/// <summary>車廂監視器設定；讀取要有電梯的「查看」授權，來源與憑證只給工程人員。</summary>
[Controller]
[Authorize]
[Route("api/elevator-cameras")]
internal sealed class ElevatorCameraController(ElevatorCameraService cameras, RoleAccess access,
    IAuthorizationService authorization) : ControllerBase
{
    [HttpGet]
    [AllowViewing]
    public async Task<IResult> ListAsync(CancellationToken token)
    {
        return await access.CanOnSubsystemAsync(User, ElevatorCameraService.Subsystem, RoleActions.View, token)
            ? Results.Ok(await cameras.ListAsync(
                (await authorization.AuthorizeAsync(User, AccountsModule.Import)).Succeeded, token))
            : Results.StatusCode(StatusCodes.Status403Forbidden);
    }

    [HttpPut("{equipmentId:guid}")]
    [Authorize(Policy = AccountsModule.Import)]
    [AuditedOperation("camera.elevator-save")]
    public Task<IResult> SaveAsync([FromRoute] Guid equipmentId, [FromBody] ElevatorCameraInput input,
        CancellationToken token)
    {
        return cameras.SaveAsync(equipmentId, input, token).ToHttpAsync();
    }
}

using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Api;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Accounts.Roles;
using Scada.Server.Modules.Audit;
using Scada.Server.Modules.EditLocks;

namespace Scada.Server.Modules.Cameras;

/// <summary>攝影機設定；讀取要有監視的「查看」授權，來源與憑證只給工程人員。</summary>
[Controller]
[Authorize]
[Route("api/cameras")]
internal sealed class CameraController(CameraService cameras, RoleAccess access, IAuthorizationService authorization,
    EditLockService locks) : ControllerBase
{
    [HttpGet]
    [AllowViewing]
    public async Task<IResult> ListAsync([FromQuery] Guid pageId, CancellationToken token)
    {
        return await access.CanOnSubsystemAsync(User, CameraService.Subsystem, RoleActions.View, token)
            ? Results.Ok(await cameras.ListAsync(pageId,
                (await authorization.AuthorizeAsync(User, AccountsModule.Import)).Succeeded, token))
            : Results.StatusCode(StatusCodes.Status403Forbidden);
    }

    [HttpPut("{id:guid}")]
    [Authorize(Policy = AccountsModule.Import)]
    [AuditedOperation("camera.save")]
    public async Task<IResult> SaveAsync([FromRoute] Guid id, [FromBody] CameraInput input, CancellationToken token)
    {
        return await GuardPagesAsync(id, input.PageId, token) ?? await cameras.SaveAsync(id, input, token).ToHttpAsync();
    }

    [HttpDelete("{id:guid}")]
    [Authorize(Policy = AccountsModule.Import)]
    [AuditedOperation("camera.delete")]
    public async Task<IResult> DeleteAsync([FromRoute] Guid id, [FromQuery] int revision, CancellationToken token)
    {
        return await GuardPagesAsync(id, null, token) ?? await cameras.DeleteAsync(id, revision, token).ToHttpAsync();
    }

    /// <summary>攝影機標記屬於監視的頁面版面：原頁面與目的頁面被他人編輯時不得寫入。</summary>
    private async Task<IResult?> GuardPagesAsync(Guid cameraId, Guid? target, CancellationToken token)
    {
        Guid?[] pages = [await cameras.PageOfAsync(cameraId, token), target];
        return pages.OfType<Guid>().Distinct()
            .Select(page => locks.Guard(EditLockKey.GraphicPage(CameraService.Subsystem, page), this))
            .FirstOrDefault(blocked => blocked is not null);
    }
}

using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Api;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Accounts.Roles;
using Scada.Server.Modules.Audit;

namespace Scada.Server.Modules.EquipmentControl.ControlGroups;

/// <summary>控制群組：查看依成員子系統的查看權；建立、修改與刪除限工程人員。</summary>
[Controller]
[Authorize]
[Route("api/control-groups")]
internal sealed class ControlGroupController(ControlGroupService groups, RoleAccess access) : ControllerBase
{
    [HttpGet]
    [AllowViewing]
    public async Task<IResult> ListAsync(CancellationToken token)
    {
        string[]? visible = await access.VisibleSubsystemsAsync(User, token);
        return visible is { Length: 0 }
            ? Results.StatusCode(StatusCodes.Status403Forbidden)
            : Results.Ok(await groups.ListAsync(visible, token));
    }

    [HttpGet("{id:guid}")]
    [AllowViewing]
    public async Task<IResult> GetAsync([FromRoute] Guid id, CancellationToken token)
    {
        string[]? visible = await access.VisibleSubsystemsAsync(User, token);
        return visible is { Length: 0 }
            ? Results.StatusCode(StatusCodes.Status403Forbidden)
            : await groups.GetAsync(id, visible, token).ToHttpAsync();
    }

    [HttpPut("{id:guid}")]
    [Authorize(Policy = AccountsModule.Import)]
    [AuditedOperation("control.group-settings")]
    public Task<IResult> SaveAsync([FromRoute] Guid id, [FromBody] ControlGroupInput input, CancellationToken token)
    {
        return groups.SaveAsync(id, input, token).ToHttpAsync();
    }

    [HttpDelete("{id:guid}")]
    [Authorize(Policy = AccountsModule.Import)]
    [AuditedOperation("control.group-delete")]
    public Task<IResult> DeleteAsync([FromRoute] Guid id, [FromQuery] int revision, CancellationToken token)
    {
        return groups.DeleteAsync(id, revision, token).ToHttpAsync();
    }
}

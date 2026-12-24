using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Api;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Accounts.Roles;
using Scada.Server.Modules.Audit;

namespace Scada.Server.Modules.EquipmentControl.VirtualButtons;

/// <summary>
/// 虛擬按鍵：查看依子系統查看權；建立、修改與刪除限工程人員；按下需所屬子系統的控制權。
/// </summary>
[Controller]
[Authorize]
[Route("api/virtual-buttons")]
internal sealed class VirtualButtonController(VirtualButtonService buttons, VirtualButtonPresses presses,
    RoleAccess access) : ControllerBase
{
    /// <summary>按下內容；Value 只用於開關型（0 關、1 開），省略時切換。</summary>
    internal sealed record PressInput(int? Value = null);

    [HttpGet]
    [AllowViewing]
    public async Task<IResult> ListAsync(CancellationToken token)
    {
        string[]? visible = await access.VisibleSubsystemsAsync(User, token);
        return visible is { Length: 0 }
            ? Results.StatusCode(StatusCodes.Status403Forbidden)
            : Results.Ok(await buttons.ListAsync(User, visible, token));
    }

    [HttpGet("{id:guid}")]
    [AllowViewing]
    public async Task<IResult> GetAsync([FromRoute] Guid id, CancellationToken token)
    {
        string[]? visible = await access.VisibleSubsystemsAsync(User, token);
        return visible is { Length: 0 }
            ? Results.StatusCode(StatusCodes.Status403Forbidden)
            : await buttons.GetAsync(id, User, visible, token).ToHttpAsync();
    }

    [HttpPut("{id:guid}")]
    [Authorize(Policy = AccountsModule.Import)]
    [AuditedOperation("control.virtual-button-settings")]
    public Task<IResult> SaveAsync([FromRoute] Guid id, [FromBody] VirtualButtonInput input, CancellationToken token)
    {
        return buttons.SaveAsync(id, input, User, token).ToHttpAsync();
    }

    [HttpDelete("{id:guid}")]
    [Authorize(Policy = AccountsModule.Import)]
    [AuditedOperation("control.virtual-button-delete")]
    public Task<IResult> DeleteAsync([FromRoute] Guid id, [FromQuery] int revision, CancellationToken token)
    {
        return buttons.DeleteAsync(id, revision, token).ToHttpAsync();
    }

    /// <summary>按下按鍵：建立一筆按下紀錄，回傳觸發的連動與逐台結果。紀錄寫入控制稽核。</summary>
    [HttpPost("{id:guid}/presses")]
    public async Task<IResult> PressAsync([FromRoute] Guid id, [FromBody] PressInput input, CancellationToken token)
    {
        if (input.Value is not (null or 0 or 1))
        {
            return Results.BadRequest();
        }

        if (await buttons.SubsystemOfAsync(id, token) is not string subsystem)
        {
            return Results.NotFound();
        }

        return await buttons.CanPressAsync(User, subsystem, token)
            ? await presses.PressAsync(id, input.Value, User.Identity!.Name!, token).ToHttpAsync()
            : Results.StatusCode(StatusCodes.Status403Forbidden);
    }
}

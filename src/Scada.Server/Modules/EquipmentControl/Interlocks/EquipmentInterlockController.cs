using System.Text.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Api;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Accounts.Roles;
using Scada.Server.Modules.Audit;

namespace Scada.Server.Modules.EquipmentControl.Interlocks;

/// <summary>
/// 連動規則：查看依子系統查看權；編輯、發布、刪除與試算限工程人員；啟停與總開關依「開關連動」權。
/// </summary>
[Controller]
[Authorize]
[Route("api/control/interlocks")]
internal sealed class EquipmentInterlockController(InterlockService interlocks, InterlockPreview previews,
    AutomationSwitch switches, RoleAccess access, AccountSessions sessions) : ControllerBase
{
    internal sealed record DraftInput(int Revision, JsonElement? Definition);
    internal sealed record EnabledInput(bool? Enabled);

    // 編輯中的草稿屬工程資料，僅供查看時不回傳。
    private bool IsEditor => sessions.IsActive(User) && User.IsInRole(AccountsModule.Engineer);

    [HttpGet]
    [AllowViewing]
    public async Task<IResult> ListAsync(CancellationToken token)
    {
        string[]? visible = await access.VisibleSubsystemsAsync(User, token);
        return visible is { Length: 0 }
            ? Results.StatusCode(StatusCodes.Status403Forbidden)
            : Results.Ok(await interlocks.ListAsync(IsEditor, visible, token));
    }

    [HttpGet("{id:guid}")]
    [AllowViewing]
    public async Task<IResult> GetAsync([FromRoute] Guid id, CancellationToken token)
    {
        string[]? visible = await access.VisibleSubsystemsAsync(User, token);
        return visible is { Length: 0 }
            ? Results.StatusCode(StatusCodes.Status403Forbidden)
            : await interlocks.GetAsync(id, IsEditor, visible, token).ToHttpAsync();
    }

    [HttpPut("{id:guid}/draft")]
    [Authorize(Policy = AccountsModule.Import)]
    [AuditedOperation("control.interlock-settings")]
    public Task<IResult> EditAsync([FromRoute] Guid id, [FromBody] DraftInput input, CancellationToken token)
    {
        return interlocks.SaveDraftAsync(id, input.Revision, input.Definition, token).ToHttpAsync();
    }

    /// <summary>發布草稿，成功回 201；不符發布條件回 400，details 帶各節點的問題。</summary>
    [HttpPost("{id:guid}/revisions")]
    [Authorize(Policy = AccountsModule.Import)]
    [AuditedOperation("control.interlock-publish")]
    public Task<IResult> PublishAsync([FromRoute] Guid id, [FromQuery] int revision, CancellationToken token)
    {
        return interlocks.PublishAsync(id, revision, token).ToHttpAsync();
    }

    [HttpPatch("{id:guid}")]
    [AuditedOperation("control.interlock-update")]
    public async Task<IResult> SetEnabledAsync([FromRoute] Guid id, [FromQuery] int revision, [FromBody] EnabledInput input,
        CancellationToken token)
    {
        if (input.Enabled is not { } enabled)
        {
            return Results.BadRequest();
        }

        HttpContext.Items[AuditedOperationAttribute.RuntimeOperationKey] =
            enabled ? "control.interlock-enable" : "control.interlock-disable";
        return await access.CanSwitchAsync(User, RoleActions.AutomationSwitch, token)
            ? await interlocks.SetEnabledAsync(id, revision, enabled, await access.VisibleSubsystemsAsync(User, token), token)
                .ToHttpAsync()
            : Results.StatusCode(StatusCodes.Status403Forbidden);
    }

    [HttpDelete("{id:guid}")]
    [Authorize(Policy = AccountsModule.Import)]
    [AuditedOperation("control.interlock-delete")]
    public Task<IResult> DeleteAsync([FromRoute] Guid id, [FromQuery] int revision, CancellationToken token)
    {
        return interlocks.DeleteAsync(id, revision, token).ToHttpAsync();
    }

    /// <summary>試算（含未儲存的內容）：回傳各節點結果與會送出的指令，不儲存、不送控制。</summary>
    [HttpPost("{id:guid}/evaluation-previews")]
    [Authorize(Policy = AccountsModule.Import)]
    public Task<IResult> PreviewAsync([FromRoute] Guid id, [FromBody] InterlockPreviewInput input, CancellationToken token)
    {
        return previews.EvaluateAsync(id, input, token).ToHttpAsync();
    }

    /// <summary>連動總開關。</summary>
    [HttpGet("/api/control/interlock-switch")]
    [AllowViewing]
    public async Task<IResult> SwitchAsync(CancellationToken token)
    {
        return await access.VisibleSubsystemsAsync(User, token) is { Length: 0 }
            ? Results.StatusCode(StatusCodes.Status403Forbidden)
            : Results.Ok(await switches.GetAsync(token));
    }

    [HttpPatch("/api/control/interlock-switch")]
    [AuditedOperation("control.interlock-switch")]
    public async Task<IResult> SetSwitchAsync([FromBody] AutomationSwitch.Input input, CancellationToken token)
    {
        if (input.Paused is not { } paused)
        {
            return Results.BadRequest();
        }

        HttpContext.Items[AuditedOperationAttribute.RuntimeOperationKey] =
            paused ? "control.interlock-pause-all" : "control.interlock-resume-all";
        return await access.CanSwitchAsync(User, RoleActions.AutomationSwitch, token)
            ? Results.Ok(await switches.SetAsync(paused, User.Identity!.Name!, token))
            : Results.StatusCode(StatusCodes.Status403Forbidden);
    }
}

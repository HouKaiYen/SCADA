using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Api;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Accounts.Roles;
using Scada.Server.Modules.Audit;

namespace Scada.Server.Modules.Energy.DemandShedding;

[Controller]
[Route("api/energy/demand-shedding")]
[Authorize]
internal sealed class DemandSheddingController(DemandSheddingSettingsService settings,
    DemandSettingsReader reader, DemandSheddingState state, ILoadSwitches switches, RoleAccess access) : ControllerBase
{
    [HttpGet("settings")]
    public async Task<IResult> GetSettingsAsync(CancellationToken token)
    {
        return Results.Ok(await reader.ReadAsync(token));
    }

    [HttpPut("settings")]
    [Authorize(Policy = AccountsModule.Import)]
    [AuditedOperation("energy.demand-shedding-settings")]
    public Task<IResult> SaveSettingsAsync([FromBody] DemandSettingsInput input, CancellationToken token)
    {
        return settings.SaveAsync(input, token).ToHttpAsync();
    }

    /// <summary>啟用或停用；依角色的「開關需量卸載連動」授權，不需要工程權限。</summary>
    [HttpPatch("settings")]
    [AuditedOperation("energy.demand-shedding-settings")]
    public async Task<IResult> SwitchAsync([FromBody] DemandSwitchInput input, CancellationToken token)
    {
        if (input.Enabled is { } enabled)
        {
            HttpContext.Items[AuditedOperationAttribute.RuntimeOperationKey] =
                enabled ? "energy.demand-shedding-enable" : "energy.demand-shedding-disable";
        }

        return await access.CanSwitchAsync(User, RoleActions.LoadSheddingSwitch, token)
            ? await settings.SwitchAsync(input, token).ToHttpAsync()
            : Results.StatusCode(StatusCodes.Status403Forbidden);
    }

    /// <summary>設備可用的啟停點；pointId 為系統判斷的結果，null 代表需要指定。</summary>
    [HttpGet("load-switches")]
    [Authorize(Policy = AccountsModule.Import)]
    public async Task<IResult> ListLoadSwitchesAsync([FromQuery] Guid[] equipmentId, CancellationToken token)
    {
        return Results.Ok(await switches.ReadAsync([.. equipmentId.Distinct().Select(id => new LoadChoice(id, null))], token));
    }

    [HttpGet("state")]
    public async Task<IResult> GetStateAsync(CancellationToken token)
    {
        return Results.Ok(await state.ReadAsync(token));
    }
}

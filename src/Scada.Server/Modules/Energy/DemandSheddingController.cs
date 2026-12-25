using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Api;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Accounts.Roles;
using Scada.Server.Modules.Audit;

namespace Scada.Server.Modules.Energy;

[Controller]
[Route("api/energy/demand-shedding")]
[Authorize]
internal sealed class DemandSheddingController(DemandSheddingSettingsService settings, DemandSimulationHistory history,
    DemandSheddingState state, ILoadSwitches switches, RoleAccess access) : ControllerBase
{
    private const int MaxReadings = 10000;
    private const int MaxReadingDevices = 100000;

    internal sealed record ReadingInput(DateTimeOffset? At, double? Kilowatts);

    /// <summary>Settings 省略時使用已啟用的案場設定。</summary>
    internal sealed record SimulationInput(DemandSettingsInput? Settings, ReadingInput[]? Readings);

    [HttpGet("settings")]
    public async Task<IResult> GetSettingsAsync(CancellationToken token)
    {
        return Results.Ok(await settings.ReadAsync(token));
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

    [HttpPost("previews")]
    public async Task<IResult> PreviewAsync([FromBody] SimulationInput input, CancellationToken token)
    {
        (DemandReplay? replay, ValidationFailure failure) = await BuildAsync(input, token);
        return replay is null
            ? OperationResponse.Validation(failure)
            : Results.Ok(new { replay.StageCount, replay.Events });
    }

    [HttpPost("runs")]
    [Authorize(Policy = AccountsModule.Import)]
    public async Task<IResult> SaveRunAsync([FromBody] SimulationInput input, CancellationToken token)
    {
        (DemandReplay? replay, ValidationFailure failure) = await BuildAsync(input, token);
        if (replay is null)
        {
            return OperationResponse.Validation(failure);
        }

        DemandSimulationHistory.Summary run = await history.SaveAsync(replay, token);
        return Results.Created($"/api/energy/demand-shedding/runs/{run.Id}", run);
    }

    [HttpGet("runs")]
    public async Task<IResult> ListRunsAsync(CancellationToken token)
    {
        return Results.Ok(await history.ListAsync(token));
    }

    [HttpGet("runs/{id:guid}")]
    public async Task<IResult> GetRunAsync([FromRoute] Guid id, CancellationToken token)
    {
        return await history.ReadAsync(id, token) is { } run ? Results.Ok(run) : Results.NotFound();
    }

    private async Task<(DemandReplay?, ValidationFailure)> BuildAsync(SimulationInput input, CancellationToken token)
    {
        ValidationFailure failure = new();
        int stageCount;
        DemandLimits? limits;
        DemandStageSettings[] stages;
        if (input.Settings is { } draft)
        {
            failure = await settings.CheckAsync(draft, true, token);
            if (failure.HasErrors)
            {
                return (null, failure);
            }

            stageCount = draft.StageCount ?? 3;
            limits = new(draft.ThresholdKw!.Value, draft.DelaySec!.Value, draft.RestoreBelowKw!.Value,
                draft.RestoreDelaySec!.Value);
            stages = [.. draft.Stages!.Take(stageCount)];
        }
        else
        {
            DemandSettingsView saved = await settings.ReadAsync(token);
            stageCount = saved.StageCount;
            limits = saved.Enabled ? saved.Limits() : null;
            stages = [.. saved.Stages.Take(stageCount)];
            if (limits is null)
            {
                failure.Add("settings", "需量卸載尚未啟用，請附上要試算的設定");
                return (null, failure);
            }
        }

        if (input.Readings is not { Length: > 0 and <= MaxReadings } readings
            || readings.Any(reading => reading?.At is null
                || (reading.Kilowatts is double value && (!double.IsFinite(value) || value < 0)))
            || readings.Zip(readings.Skip(1)).Any(pair => pair.Second.At <= pair.First.At)
            || readings.Length * stages.Sum(stage => stage.DeviceIds!.Length) > MaxReadingDevices)
        {
            failure.Add("readings", "需量資料須依時間遞增、不可為負，且不超過筆數上限");
            return (null, failure);
        }

        DemandStage[] configuration = [.. stages.Select(stage => new DemandStage(stage.DeviceIds!)
        {
            EstimatedKw = stage.EstimatedKw,
            AlarmLevel = stage.AlarmLevel,
            AlarmText = stage.AlarmText
        })];
        DemandReading[] series = [.. readings.Select(reading => new DemandReading(reading.At!.Value, reading.Kilowatts))];
        return (new DemandReplay(stageCount, configuration, series,
            DemandSheddingSimulation.Run(limits, configuration, series))
        { Limits = limits }, failure);
    }
}

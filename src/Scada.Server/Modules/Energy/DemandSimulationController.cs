using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Modules.Accounts;

namespace Scada.Server.Modules.Energy;

[Controller]
[Route("api/energy/demand/simulation")]
[Authorize]
internal sealed class DemandSimulationController(DemandSimulationHistory history) : ControllerBase
{
    internal sealed record SimulationInput(int? StageCount, StageInput[]? Stages, ReadingInput[]? Readings);
    internal sealed record StageInput(double? ShedAbove, double? RestoreAtOrBelow, int? DelaySeconds, Guid[]? Devices);
    internal sealed record ReadingInput(DateTimeOffset? At, double? Kilowatts);
    internal sealed record ConfigurationInput(bool? Enabled, int? StageCount, StageInput[]? Stages);

    [HttpGet("configuration")]
    public async Task<IResult> ConfigurationAsync(CancellationToken token)
    {
        return Results.Ok(await history.ConfigurationAsync(token));
    }

    [HttpPut("configuration")]
    [Authorize(Policy = AccountsModule.Import)]
    public async Task<IResult> ConfigureAsync([FromBody] ConfigurationInput input, CancellationToken token)
    {
        if (input.Enabled is not bool enabled || input.Stages is null
            || ParseStages(input.StageCount, input.Stages) is null)
        {
            return Results.BadRequest();
        }

        SiteDemandConfiguration configuration = new(enabled, input.Stages.Length, input.Stages);
        await history.SaveConfigurationAsync(configuration, token);
        return Results.Ok(configuration);
    }

    private async Task<SimulationInput?> ResolveAsync(SimulationInput input, CancellationToken token)
    {
        if (input.StageCount is not null || input.Stages is not null)
        {
            return input;
        }

        SiteDemandConfiguration configuration = await history.ConfigurationAsync(token);
        return configuration.Enabled ? input with { StageCount = configuration.StageCount, Stages = configuration.Stages } : null;
    }

    [HttpPost("~/api/energy/demand/simulation-previews")]
    public async Task<IResult> ReplayAsync([FromBody] SimulationInput input, CancellationToken token)
    {
        return Build(await ResolveAsync(input, token)) is { } replay ? Results.Ok(new { replay.StageCount, replay.Events }) : Results.BadRequest();
    }

    [HttpPost("runs")]
    [Authorize(Policy = AccountsModule.Import)]
    public async Task<IResult> SaveAsync([FromBody] SimulationInput input, CancellationToken token)
    {
        if (Build(await ResolveAsync(input, token)) is not { } replay)
        {
            return Results.BadRequest();
        }

        DemandSimulationHistory.Summary run = await history.SaveAsync(replay, token);
        return Results.Created($"/api/energy/demand/simulation/runs/{run.Id}", run);
    }

    [HttpGet("runs")]
    public async Task<IResult> ListAsync(CancellationToken token)
    {
        return Results.Ok(await history.ListAsync(token));
    }

    [HttpGet("runs/{id:guid}")]
    public async Task<IResult> GetAsync([FromRoute] Guid id, CancellationToken token)
    {
        return await history.ReadAsync(id, token) is { } run ? Results.Ok(run) : Results.NotFound();
    }

    private static DemandStage[]? ParseStages(int? stageCount, StageInput[]? stages)
    {
        if (stages is not { Length: 2 or 3 }
            || stages.Any(stage => stage is not
            {
                ShedAbove: not null,
                RestoreAtOrBelow: not null,
                DelaySeconds: >= 0 and <= 86400,
                Devices.Length: > 0 and <= 500
            }))
        {
            return null;
        }

        try
        {
            DemandStage[] configuration = stages.Select(stage => new DemandStage(stage.ShedAbove!.Value,
                stage.RestoreAtOrBelow!.Value, TimeSpan.FromSeconds(stage.DelaySeconds!.Value), stage.Devices!)).ToArray();
            _ = new DemandSheddingSimulation(stageCount, configuration);
            return configuration;
        }
        catch (ArgumentException)
        {
            return null;
        }
    }

    private static DemandReplay? Build(SimulationInput? input)
    {
        if (input?.Readings is not { Length: > 0 and <= 10000 } readings
            || ParseStages(input.StageCount, input.Stages) is not { } configuration
            || readings.Any(reading => reading?.At is null
                || (reading.Kilowatts is double value && (!double.IsFinite(value) || value < 0)))
            || readings.Length * configuration.Sum(stage => stage.Devices.Length) > 100000)
        {
            return null;
        }

        try
        {
            DemandReading[] series = readings.Select(reading => new DemandReading(reading.At!.Value, reading.Kilowatts)).ToArray();
            DemandSheddingSimulation simulation = new(input.StageCount, configuration);
            return new DemandReplay(configuration.Length, configuration, series, simulation.Run(series));
        }
        catch (ArgumentException)
        {
            return null;
        }
    }
}

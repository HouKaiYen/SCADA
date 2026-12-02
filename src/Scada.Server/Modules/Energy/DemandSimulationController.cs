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

    [HttpPost]
    public IResult Replay([FromBody] SimulationInput input)
    {
        return Build(input) is { } replay ? Results.Ok(new { replay.StageCount, replay.Events }) : Results.BadRequest();
    }

    [HttpPost("runs")]
    [Authorize(Policy = AccountsModule.Import)]
    public async Task<IResult> SaveAsync([FromBody] SimulationInput input, CancellationToken token)
    {
        if (Build(input) is not { } replay)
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

    private static DemandReplay? Build(SimulationInput input)
    {
        if (input.Stages is not { Length: 2 or 3 } stages || input.Readings is not { Length: > 0 and <= 10000 } readings
            || stages.Any(stage => stage is not
            {
                ShedAbove: not null,
                RestoreAtOrBelow: not null,
                DelaySeconds: >= 0 and <= 86400,
                Devices.Length: > 0 and <= 500
            })
            || readings.Any(reading => reading?.At is null
                || (reading.Kilowatts is double value && (!double.IsFinite(value) || value < 0)))
            || readings.Length * stages.Sum(stage => stage.Devices!.Length) > 100000)
        {
            return null;
        }

        try
        {
            DemandStage[] configuration = stages.Select(stage => new DemandStage(stage.ShedAbove!.Value,
                stage.RestoreAtOrBelow!.Value, TimeSpan.FromSeconds(stage.DelaySeconds!.Value), stage.Devices!)).ToArray();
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

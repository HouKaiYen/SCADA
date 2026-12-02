using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Scada.Server.Modules.Energy;

[Controller]
[Route("api/energy/demand/simulation")]
[Authorize]
internal sealed class DemandSimulationController : ControllerBase
{
    internal sealed record SimulationInput(int? StageCount, StageInput[]? Stages, ReadingInput[]? Readings);
    internal sealed record StageInput(double? ShedAbove, double? RestoreAtOrBelow, int? DelaySeconds, Guid[]? Devices);
    internal sealed record ReadingInput(DateTimeOffset? At, double? Kilowatts);

    [HttpPost]
    public IResult Replay([FromBody] SimulationInput input)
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
                || (reading.Kilowatts is double value && (!double.IsFinite(value) || value < 0))))
        {
            return Results.BadRequest();
        }

        try
        {
            DemandStage[] configuration = stages.Select(stage => new DemandStage(stage.ShedAbove!.Value,
                stage.RestoreAtOrBelow!.Value, TimeSpan.FromSeconds(stage.DelaySeconds!.Value), stage.Devices!)).ToArray();
            DemandReading[] series = readings.Select(reading => new DemandReading(reading.At!.Value, reading.Kilowatts)).ToArray();
            DemandSheddingSimulation simulation = new(input.StageCount, configuration);
            return Results.Ok(new { stageCount = configuration.Length, events = simulation.Run(series) });
        }
        catch (ArgumentException)
        {
            return Results.BadRequest();
        }
    }
}

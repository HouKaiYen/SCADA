namespace Scada.Server.Modules.Energy;

internal sealed record DemandSimulationRun(Guid Id, DateTimeOffset CreatedAt, int StageCount, string ReplayJson);

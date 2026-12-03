using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using System.Text.Json;

namespace Scada.Server.Modules.Energy;

internal sealed record DemandReplay(int StageCount, DemandStage[] Stages, DemandReading[] Readings, DemandStageEvent[] Events);
internal sealed record SiteDemandConfiguration(bool Enabled, int StageCount, DemandSimulationController.StageInput[] Stages);

internal sealed class DemandSimulationHistory(ScadaDbContext database, TimeProvider clock)
{
    internal sealed record Summary(Guid Id, DateTimeOffset CreatedAt, int StageCount);
    internal sealed record SavedRun(Guid Id, DateTimeOffset CreatedAt, DemandReplay Replay);

    public async Task<SiteDemandConfiguration> ConfigurationAsync(CancellationToken token)
    {
        string? json = await database.Database.SqlQuery<string>(
            $"""SELECT configuration::text AS "Value" FROM scada_demand_configuration WHERE singleton""")
            .SingleOrDefaultAsync(token);
        return json is null ? new(false, 3, []) : JsonSerializer.Deserialize<SiteDemandConfiguration>(json)!;
    }

    public Task SaveConfigurationAsync(SiteDemandConfiguration configuration, CancellationToken token) =>
        database.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO scada_demand_configuration (singleton, configuration)
            VALUES (true, CAST({JsonSerializer.Serialize(configuration)} AS jsonb))
            ON CONFLICT (singleton) DO UPDATE SET configuration = EXCLUDED.configuration
            """, token);

    public async Task<Summary> SaveAsync(DemandReplay replay, CancellationToken token)
    {
        DemandSimulationRun row = new(Guid.NewGuid(), clock.GetUtcNow(), replay.StageCount, JsonSerializer.Serialize(replay));
        database.Add(row);
        await database.SaveChangesAsync(token);
        return new Summary(row.Id, row.CreatedAt, row.StageCount);
    }

    public Task<List<Summary>> ListAsync(CancellationToken token) =>
        database.Set<DemandSimulationRun>().AsNoTracking().OrderByDescending(run => run.CreatedAt).ThenByDescending(run => run.Id)
            .Take(100).Select(run => new Summary(run.Id, run.CreatedAt, run.StageCount)).ToListAsync(token);

    public async Task<SavedRun?> ReadAsync(Guid id, CancellationToken token)
    {
        DemandSimulationRun? row = await database.Set<DemandSimulationRun>().AsNoTracking()
            .SingleOrDefaultAsync(run => run.Id == id, token);
        if (row is null)
        {
            return null;
        }

        DemandReplay replay = JsonSerializer.Deserialize<DemandReplay>(row.ReplayJson)!;
        if (replay.Events.Any(stageEvent => stageEvent.Feedback.Length == 0))
        {
            replay = replay with { Events = DemandSheddingSimulation.AddFeedback(replay.Events) };
        }

        return new SavedRun(row.Id, row.CreatedAt, replay);
    }
}

using Microsoft.EntityFrameworkCore;

namespace Scada.Server.Modules.Energy;

internal sealed record DemandSimulationRun(Guid Id, DateTimeOffset CreatedAt, int StageCount, string ReplayJson)
{
    public static void Configure(ModelBuilder model) => model.Entity<DemandSimulationRun>(runs =>
    {
        runs.ToTable("scada_demand_simulation_runs");
        runs.HasKey(run => run.Id);
        runs.HasIndex(run => run.CreatedAt);
        runs.Property(run => run.ReplayJson).HasColumnType("jsonb");
    });
}

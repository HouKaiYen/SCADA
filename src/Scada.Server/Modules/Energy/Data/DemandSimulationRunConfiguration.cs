using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Scada.Server.Modules.Energy;

internal sealed class DemandSimulationRunConfiguration : IEntityTypeConfiguration<DemandSimulationRun>
{
    public void Configure(EntityTypeBuilder<DemandSimulationRun> runs)
    {
        runs.ToTable("scada_demand_simulation_runs");
        runs.HasKey(run => run.Id);
        runs.HasIndex(run => run.CreatedAt);
        runs.Property(run => run.ReplayJson).HasColumnType("jsonb");
    }
}

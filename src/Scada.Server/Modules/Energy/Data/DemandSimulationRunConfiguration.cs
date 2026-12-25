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
        runs.Property(run => run.ReplayJson).HasColumnType("jsonb")
            .HasComment("模擬過程，供重播");
        runs.Property(item => item.Id).HasComment("執行識別碼");
        runs.Property(item => item.CreatedAt).HasComment("執行時間");
        runs.Property(item => item.StageCount).HasComment("卸載段數");
        runs.ToTable(table => table.HasComment("需量卸載模擬的執行紀錄"));
    }
}

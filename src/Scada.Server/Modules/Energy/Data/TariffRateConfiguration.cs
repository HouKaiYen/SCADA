using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Scada.Server.Modules.Energy;

internal sealed class TariffRatePlanConfiguration : IEntityTypeConfiguration<TariffRatePlan>
{
    public void Configure(EntityTypeBuilder<TariffRatePlan> entity)
    {
        entity.ToTable("scada_tariff_rate_plans", table => table.HasComment("各計價方案費率版本的修訂號"));
        entity.HasKey(item => item.PlanId).HasName("pk_tariff_rate_plans");
        entity.Property(item => item.PlanId).HasColumnName("plan_id").HasMaxLength(32).HasComment("計價方案代碼");
        entity.Property(item => item.Revision).HasColumnName("revision").IsConcurrencyToken().HasComment("修訂號，偵測多人同時修改");
    }
}

internal sealed class TariffRateVersionConfiguration : IEntityTypeConfiguration<TariffRateVersion>
{
    public void Configure(EntityTypeBuilder<TariffRateVersion> entity)
    {
        entity.ToTable("scada_tariff_rate_versions", table => table.HasComment("計價方案的費率生效版本"));
        entity.HasKey(item => item.Id).HasName("pk_tariff_rate_versions");
        entity.Property(item => item.Id).HasColumnName("id").ValueGeneratedNever().HasComment("版本識別碼");
        entity.Property(item => item.PlanId).HasColumnName("plan_id").HasMaxLength(32).HasComment("計價方案代碼");
        entity.Property(item => item.EffectiveFrom).HasColumnName("effective_from").HasComment("開始生效的日期（現場時間）");
        entity.HasIndex(item => new { item.PlanId, item.EffectiveFrom }).IsUnique().HasDatabaseName("ux_tariff_rate_versions_date");
        entity.HasOne<TariffRatePlan>().WithMany().HasForeignKey(item => item.PlanId)
            .OnDelete(DeleteBehavior.Cascade).HasConstraintName("fk_tariff_rate_versions_plan");
        entity.HasMany(item => item.Rates).WithOne().HasForeignKey(item => item.VersionId)
            .OnDelete(DeleteBehavior.Cascade).HasConstraintName("fk_tariff_rates_version");
    }
}

internal sealed class TariffRateConfiguration : IEntityTypeConfiguration<TariffRate>
{
    public void Configure(EntityTypeBuilder<TariffRate> entity)
    {
        entity.ToTable("scada_tariff_rates", table =>
        {
            table.HasComment("費率版本的各項單價");
            table.HasCheckConstraint("ck_tariff_rates_amount", "amount >= 0");
        });
        entity.HasKey(item => new { item.VersionId, item.Item }).HasName("pk_tariff_rates");
        entity.Property(item => item.VersionId).HasColumnName("version_id").HasComment("版本識別碼");
        entity.Property(item => item.Item).HasColumnName("item").HasMaxLength(32).HasComment("單價項目代碼，依方案的計價結構");
        entity.Property(item => item.Amount).HasColumnName("amount").HasPrecision(12, 4).HasComment("金額（元）");
    }
}

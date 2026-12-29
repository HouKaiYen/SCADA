using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Scada.Server.Modules.Site;

namespace Scada.Server.Modules.ConfigVersions;

internal sealed class ConfigVersionPlanConfiguration : IEntityTypeConfiguration<ConfigVersionPlan>
{
    public void Configure(EntityTypeBuilder<ConfigVersionPlan> entity)
    {
        entity.ToTable("scada_config_version_plans", table => table.HasComment("工程設定版本用到的平面圖，使圖檔保留到版本刪除"));
        entity.HasKey(item => new { item.VersionId, item.PlanId }).HasName("pk_config_version_plans");
        entity.Property(item => item.VersionId).HasColumnName("version_id").HasComment("版本識別碼");
        entity.Property(item => item.PlanId).HasColumnName("plan_id").HasComment("平面圖識別碼");
        entity.HasIndex(item => item.PlanId).HasDatabaseName("ix_config_version_plans_plan");
        entity.HasOne<ConfigVersion>().WithMany().HasForeignKey(item => item.VersionId)
            .HasConstraintName("fk_config_version_plans_version").OnDelete(DeleteBehavior.Cascade);
        entity.HasOne<SitePlan>().WithMany().HasForeignKey(item => item.PlanId)
            .HasConstraintName("fk_config_version_plans_plan").OnDelete(DeleteBehavior.Restrict);
    }
}

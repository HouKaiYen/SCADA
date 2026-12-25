using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Scada.Server.Modules.Equipment;

namespace Scada.Server.Modules.Energy;

internal sealed class MeterSamplingDefaultsConfiguration : IEntityTypeConfiguration<MeterSamplingDefaults>
{
    public void Configure(EntityTypeBuilder<MeterSamplingDefaults> entity)
    {
        entity.ToTable("scada_meter_sampling_defaults", table =>
        {
            table.HasComment("水電表歷史儲存的案場預設（單一列）");
            table.HasCheckConstraint("ck_meter_sampling_defaults_single", "id = 1");
            table.HasCheckConstraint("ck_meter_sampling_defaults_values",
                "period_sec BETWEEN 5 AND 86400 AND change_by >= 0");
        });
        entity.HasKey(item => item.Id).HasName("pk_meter_sampling_defaults");
        entity.Property(item => item.Id).HasColumnName("id").ValueGeneratedNever().HasComment("固定為 1");
        entity.Property(item => item.PeriodSec).HasColumnName("period_sec").HasComment("預設儲存週期（秒）");
        entity.Property(item => item.ChangeBy).HasColumnName("change_by").HasComment("預設數值變化門檻；0 為不依變化儲存");
        entity.Property(item => item.Revision).HasColumnName("revision").IsConcurrencyToken().HasComment("修訂號，偵測多人同時修改");
    }
}

internal sealed class TariffSettingsConfiguration : IEntityTypeConfiguration<TariffSettings>
{
    public void Configure(EntityTypeBuilder<TariffSettings> entity)
    {
        entity.ToTable("scada_tariff_settings", table =>
        {
            table.HasComment("電表與水表的計費設定");
            table.HasCheckConstraint("ck_tariff_settings_kind", "kind IN ('electric', 'water')");
            table.HasCheckConstraint("ck_tariff_settings_billing",
                "billing_equipment_id IS NULL OR billing_virtual_meter_id IS NULL");
            table.HasCheckConstraint("ck_tariff_settings_caliber", "(kind = 'water') = (caliber IS NOT NULL)");
        });
        entity.HasKey(item => item.Kind).HasName("pk_tariff_settings");
        entity.Property(item => item.Kind).HasColumnName("kind").HasMaxLength(16).HasComment("表的類型：electric 電表、water 水表");
        entity.Property(item => item.BillingEquipmentId).HasColumnName("billing_equipment_id").HasComment("計費的實體表；未指定為空");
        entity.Property(item => item.BillingVirtualMeterId).HasColumnName("billing_virtual_meter_id")
            .HasComment("計費的虛擬電表；未指定為空");
        entity.Property(item => item.Caliber).HasColumnName("caliber").HasComment("水表口徑（mm）；電表為空");
        entity.Property(item => item.Revision).HasColumnName("revision").IsConcurrencyToken().HasComment("修訂號，偵測多人同時修改");
        entity.HasOne<EquipmentItem>().WithMany().HasForeignKey(item => item.BillingEquipmentId)
            .OnDelete(DeleteBehavior.SetNull).HasConstraintName("fk_tariff_settings_equipment");
        entity.HasOne<VirtualMeter>().WithMany().HasForeignKey(item => item.BillingVirtualMeterId)
            .OnDelete(DeleteBehavior.SetNull).HasConstraintName("fk_tariff_settings_virtual_meter");
    }
}

internal sealed class TariffShownPlanConfiguration : IEntityTypeConfiguration<TariffShownPlan>
{
    public void Configure(EntityTypeBuilder<TariffShownPlan> entity)
    {
        entity.ToTable("scada_tariff_shown_plans", table => table.HasComment("要在能源管理顯示的計價方案"));
        entity.HasKey(item => new { item.Kind, item.PlanId }).HasName("pk_tariff_shown_plans");
        entity.Property(item => item.Kind).HasColumnName("kind").HasMaxLength(16).HasComment("表的類型");
        entity.Property(item => item.PlanId).HasColumnName("plan_id").HasMaxLength(32).HasComment("計價方案代碼");
        entity.HasOne<TariffSettings>().WithMany().HasForeignKey(item => item.Kind)
            .OnDelete(DeleteBehavior.Cascade).HasConstraintName("fk_tariff_shown_plans_settings");
    }
}

internal sealed class MeterCardOrderConfiguration : IEntityTypeConfiguration<MeterCardOrder>
{
    public void Configure(EntityTypeBuilder<MeterCardOrder> entity)
    {
        entity.ToTable("scada_meter_card_orders", table => table.HasComment("水電表卡片排列順序的版本"));
        entity.HasKey(item => item.Kind).HasName("pk_meter_card_orders");
        entity.Property(item => item.Kind).HasColumnName("kind").HasMaxLength(16).HasComment("表的類型");
        entity.Property(item => item.Revision).HasColumnName("revision").IsConcurrencyToken().HasComment("修訂號，偵測多人同時修改");
    }
}

internal sealed class MeterCardPositionConfiguration : IEntityTypeConfiguration<MeterCardPosition>
{
    public void Configure(EntityTypeBuilder<MeterCardPosition> entity)
    {
        entity.ToTable("scada_meter_card_positions", table => table.HasComment("水電表卡片的排列位置"));
        entity.HasKey(item => item.EquipmentId).HasName("pk_meter_card_positions");
        entity.Property(item => item.EquipmentId).HasColumnName("equipment_id").ValueGeneratedNever().HasComment("設備識別碼");
        entity.Property(item => item.Kind).HasColumnName("kind").HasMaxLength(16).HasComment("表的類型");
        entity.Property(item => item.Position).HasColumnName("position").HasComment("排列位置，由 0 起");
        entity.HasOne<MeterCardOrder>().WithMany().HasForeignKey(item => item.Kind)
            .OnDelete(DeleteBehavior.Cascade).HasConstraintName("fk_meter_card_positions_order");
        entity.HasOne<EquipmentItem>().WithMany().HasForeignKey(item => item.EquipmentId)
            .OnDelete(DeleteBehavior.Cascade).HasConstraintName("fk_meter_card_positions_equipment");
    }
}

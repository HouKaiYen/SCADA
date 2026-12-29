using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Scada.Server.Modules.Equipment;

namespace Scada.Server.Modules.Energy;

internal sealed class DemandSheddingSettingsConfiguration : IEntityTypeConfiguration<DemandSheddingSettings>
{
    public void Configure(EntityTypeBuilder<DemandSheddingSettings> entity)
    {
        entity.ToTable("scada_demand_shedding_settings", table =>
        {
            table.HasComment("需量卸載的全案場共用設定，只有一列");
            table.HasCheckConstraint("ck_demand_shedding_settings_single", "id = 1");
            table.HasCheckConstraint("ck_demand_shedding_settings_stage_count", "stage_count IN (2, 3)");
            table.HasCheckConstraint("ck_demand_shedding_settings_source",
                "source_equipment_id IS NULL OR source_virtual_meter_id IS NULL");
            table.HasCheckConstraint("ck_demand_shedding_settings_sample_interval", "sample_interval_sec BETWEEN 1 AND 30");
        });
        entity.HasKey(item => item.Id).HasName("pk_demand_shedding_settings");
        entity.Property(item => item.Id).HasColumnName("id").ValueGeneratedNever().HasComment("固定為 1");
        entity.Property(item => item.Revision).HasColumnName("revision").IsConcurrencyToken().HasComment("修訂號，偵測多人同時修改");
        entity.Property(item => item.Enabled).HasColumnName("enabled").HasComment("是否啟用實際卸載與復歸");
        entity.Property(item => item.StageCount).HasColumnName("stage_count").HasComment("使用的階段數（2 或 3）");
        entity.Property(item => item.SourceEquipmentId).HasColumnName("source_equipment_id").HasComment("需量來源的實體電表設備");
        entity.Property(item => item.SourceVirtualMeterId).HasColumnName("source_virtual_meter_id").HasComment("需量來源的虛擬電表");
        entity.Property(item => item.ContractKw).HasColumnName("contract_kw").HasComment("契約容量（kW）");
        entity.Property(item => item.ThresholdKw).HasColumnName("threshold_kw").HasComment("共用卸載門檻（kW）");
        entity.Property(item => item.DelaySec).HasColumnName("delay_sec").HasComment("共用卸載延遲（秒）");
        entity.Property(item => item.RestoreBelowKw).HasColumnName("restore_below_kw").HasComment("共用復歸值（kW）");
        entity.Property(item => item.RestoreDelaySec).HasColumnName("restore_delay_sec").HasComment("共用復歸延遲（秒）");
        entity.Property(item => item.SampleIntervalSec).HasColumnName("sample_interval_sec")
            .HasDefaultValue(DemandSheddingSettings.DefaultSampleIntervalSec).HasComment("需量取樣間隔（秒，1 到 30）");
        entity.Property(item => item.NeedsReview).HasColumnName("needs_review").HasComment("由舊版設定遷移，待工程人員確認");
        entity.HasOne<EquipmentItem>().WithMany().HasForeignKey(item => item.SourceEquipmentId)
            .OnDelete(DeleteBehavior.Restrict).HasConstraintName("fk_demand_shedding_settings_equipment");
        entity.HasOne<VirtualMeter>().WithMany().HasForeignKey(item => item.SourceVirtualMeterId)
            .OnDelete(DeleteBehavior.Restrict).HasConstraintName("fk_demand_shedding_settings_virtual_meter");
    }
}

internal sealed class DemandSheddingStageConfiguration : IEntityTypeConfiguration<DemandSheddingStage>
{
    public void Configure(EntityTypeBuilder<DemandSheddingStage> entity)
    {
        entity.ToTable("scada_demand_shedding_stages", table =>
        {
            table.HasComment("需量卸載各階段的設定；改為較少階段時保留未使用的階段");
            table.HasCheckConstraint("ck_demand_shedding_stages_stage", "stage BETWEEN 1 AND 3");
            table.HasCheckConstraint("ck_demand_shedding_stages_level", "alarm_level IN ('提示', '一般', '重大')");
        });
        entity.HasKey(item => item.Stage).HasName("pk_demand_shedding_stages");
        entity.Property(item => item.Stage).HasColumnName("stage").ValueGeneratedNever().HasComment("階段編號（由 1 起算）");
        entity.Property(item => item.EstimatedKw).HasColumnName("estimated_kw").HasComment("這個階段卸載後預估降低的需量（kW）");
        entity.Property(item => item.AlarmLevel).HasColumnName("alarm_level").HasComment("卸載時產生的警報等級");
        entity.Property(item => item.AlarmText).HasColumnName("alarm_text").HasMaxLength(200).HasComment("卸載時產生的警報文字");
    }
}

internal sealed class DemandSheddingDeviceConfiguration : IEntityTypeConfiguration<DemandSheddingDevice>
{
    public void Configure(EntityTypeBuilder<DemandSheddingDevice> entity)
    {
        entity.ToTable("scada_demand_shedding_devices", table => table.HasComment("各階段卸載的設備；一台設備只屬於一個階段"));
        entity.HasKey(item => item.EquipmentId).HasName("pk_demand_shedding_devices");
        entity.Property(item => item.EquipmentId).HasColumnName("equipment_id").ValueGeneratedNever().HasComment("設備識別碼");
        entity.Property(item => item.Stage).HasColumnName("stage").HasComment("所屬階段");
        entity.Property(item => item.Position).HasColumnName("position").HasComment("階段內的顯示順序");
        entity.Property(item => item.SwitchPointId).HasColumnName("switch_point_id").HasComment("指定的啟停點位；空值代表自動判斷");
        entity.HasOne<EquipmentPoint>().WithMany().HasForeignKey(item => item.SwitchPointId)
            .OnDelete(DeleteBehavior.SetNull).HasConstraintName("fk_demand_shedding_devices_switch_point");
        entity.HasOne<DemandSheddingStage>().WithMany().HasForeignKey(item => item.Stage)
            .OnDelete(DeleteBehavior.Cascade).HasConstraintName("fk_demand_shedding_devices_stage");
        entity.HasOne<EquipmentItem>().WithMany().HasForeignKey(item => item.EquipmentId)
            .OnDelete(DeleteBehavior.Cascade).HasConstraintName("fk_demand_shedding_devices_equipment");
    }
}

using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Scada.Server.Modules.Energy;

internal sealed class DemandSheddingEventConfiguration : IEntityTypeConfiguration<DemandSheddingEvent>
{
    public void Configure(EntityTypeBuilder<DemandSheddingEvent> entity)
    {
        entity.ToTable("scada_demand_shedding_events", table =>
        {
            table.HasComment("需量卸載與復歸的事件");
            table.HasCheckConstraint("ck_demand_shedding_events_direction", "direction IN ('shed', 'restore', 'end')");
        });
        entity.HasKey(item => item.Id).HasName("pk_demand_shedding_events");
        entity.Property(item => item.Id).HasColumnName("id").ValueGeneratedNever().HasComment("事件識別碼");
        entity.Property(item => item.Stage).HasColumnName("stage").HasComment("階段編號");
        entity.Property(item => item.Direction).HasColumnName("direction").HasMaxLength(8).HasComment("shed 卸載、restore 復歸、end 停用時結束");
        entity.Property(item => item.OccurredAt).HasColumnName("occurred_at").HasComment("發生時間（UTC）");
        entity.Property(item => item.DemandKw).HasColumnName("demand_kw").HasComment("當時的實際需量（kW）；停用時結束沒有數值");
        entity.HasIndex(item => item.OccurredAt).HasDatabaseName("ix_demand_shedding_events_time");
    }
}

internal sealed class DemandSheddingCommandConfiguration : IEntityTypeConfiguration<DemandSheddingCommand>
{
    public void Configure(EntityTypeBuilder<DemandSheddingCommand> entity)
    {
        entity.ToTable("scada_demand_shedding_commands", table =>
        {
            table.HasComment("事件中每台設備的命令結果");
            table.HasCheckConstraint("ck_demand_shedding_commands_result",
                "result IN ('pending', 'written', 'failed', 'skipped')");
        });
        entity.HasKey(item => new { item.EventId, item.EquipmentId }).HasName("pk_demand_shedding_commands");
        entity.Property(item => item.EventId).HasColumnName("event_id").HasComment("事件識別碼");
        entity.Property(item => item.EquipmentId).HasColumnName("equipment_id").HasComment("設備識別碼；設備刪除後仍保留紀錄");
        entity.Property(item => item.EquipmentName).HasColumnName("equipment_name").HasComment("當時的設備名稱");
        entity.Property(item => item.Position).HasColumnName("position").HasComment("階段內的順序");
        entity.Property(item => item.PointId).HasColumnName("point_id").HasComment("啟停點位；找不到唯一的啟停點時為空");
        entity.Property(item => item.RunningBefore).HasColumnName("running_before").HasComment("送出前是否在運轉；讀不到時為空");
        entity.Property(item => item.Result).HasColumnName("result").HasMaxLength(8).HasComment("結果：pending 待送、written 已寫入、failed 失敗、skipped 未下命令");
        entity.Property(item => item.Reason).HasColumnName("reason").HasComment("未下命令或失敗的原因");
        entity.Property(item => item.Feedback).HasColumnName("feedback").HasMaxLength(16).HasComment("實際值確認結果");
        entity.HasOne<DemandSheddingEvent>().WithMany().HasForeignKey(item => item.EventId)
            .OnDelete(DeleteBehavior.Cascade).HasConstraintName("fk_demand_shedding_commands_event");
    }
}

internal sealed class DemandSheddingActiveStageConfiguration : IEntityTypeConfiguration<DemandSheddingActiveStage>
{
    public void Configure(EntityTypeBuilder<DemandSheddingActiveStage> entity)
    {
        entity.ToTable("scada_demand_shedding_active", table => table.HasComment("目前已卸載的階段，重新啟動後接著執行"));
        entity.HasKey(item => item.Stage).HasName("pk_demand_shedding_active");
        entity.Property(item => item.Stage).HasColumnName("stage").ValueGeneratedNever().HasComment("階段編號");
        entity.Property(item => item.EventId).HasColumnName("event_id").HasComment("卸載事件識別碼");
        entity.HasOne<DemandSheddingEvent>().WithMany().HasForeignKey(item => item.EventId)
            .OnDelete(DeleteBehavior.Cascade).HasConstraintName("fk_demand_shedding_active_event");
    }
}

using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Scada.Server.Database.Changes;

internal sealed class DataChangeConfiguration : IEntityTypeConfiguration<DataChange>
{
    public void Configure(EntityTypeBuilder<DataChange> entity)
    {
        entity.ToTable("scada_settings_changes", table => table.HasComment("設定與警報的變更記號，由觸發程序寫入；背景工作據此決定是否重讀"));
        entity.HasKey(item => new { item.Kind, item.TransactionId }).HasName("scada_settings_changes_pkey");
        entity.Property(item => item.Kind).HasColumnName("kind").HasMaxLength(16).HasComment("變更種類：settings 設定、alarms 警報事件");
        entity.Property(item => item.TransactionId).HasColumnName("transaction_id").HasColumnType("xid8")
            .HasComment("寫入的交易編號，同一筆交易只留一列");
        entity.Property(item => item.ChangedAt).HasColumnName("changed_at").HasDefaultValueSql("clock_timestamp()")
            .HasComment("寫入時間，供清除舊記號");
    }
}

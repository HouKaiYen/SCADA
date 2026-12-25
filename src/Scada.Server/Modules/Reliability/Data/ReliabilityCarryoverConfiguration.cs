using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Scada.Server.Modules.Reliability;

internal sealed class ReliabilityCarryoverConfiguration : IEntityTypeConfiguration<ReliabilityCarryover>
{
    public void Configure(EntityTypeBuilder<ReliabilityCarryover> entity)
    {
        // 不設外鍵：套用設定版本會先刪除再寫回設備與可靠度設定，累計不可跟著消失
        entity.ToTable("scada_reliability_carryovers", table => table.HasComment(
            "過期讀值刪除前保存的可靠度累計，之後的計算由此接續"));
        entity.HasKey(item => new { item.EquipmentId, item.EffectiveAt }).HasName("pk_reliability_carryovers");
        entity.Property(item => item.EquipmentId).HasColumnName("equipment_id").HasComment("設備識別碼");
        entity.Property(item => item.EffectiveAt).HasColumnName("effective_at").HasComment("可靠度設定的生效時間，與設定版本對應");
        entity.Property(item => item.Through).HasColumnName("through").HasComment("累計到此時間為止（不含）");
        entity.Property(item => item.Operating).HasColumnName("operating").HasComment("累計運轉時間");
        entity.Property(item => item.Overload).HasColumnName("overload").HasComment("累計過載時間");
        entity.Property(item => item.Offline).HasColumnName("offline").HasComment("累計離線時間");
    }
}

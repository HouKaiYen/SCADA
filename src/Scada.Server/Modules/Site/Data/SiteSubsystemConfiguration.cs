using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Scada.Server.Modules.Site;

internal sealed class SiteSubsystemConfiguration : IEntityTypeConfiguration<SiteSubsystem>
{
    public void Configure(EntityTypeBuilder<SiteSubsystem> entity)
    {
        entity.ToTable("scada_site_subsystems", table =>
        {
            table.HasComment("子系統啟用狀態；沒有資料的子系統視為未啟用");
            table.HasCheckConstraint("ck_site_subsystems_id", "length(trim(id)) > 0");
        });
        entity.HasKey(subsystem => subsystem.Id).HasName("pk_site_subsystems");
        entity.Property(subsystem => subsystem.Id).HasColumnName("id").HasMaxLength(32)
            .HasComment("子系統代碼，例如 parking、lighting，合法清單由伺服器常數定義");
        entity.Property(subsystem => subsystem.Enabled).HasColumnName("enabled").HasComment("是否啟用");
        entity.Property(subsystem => subsystem.SortOrder).HasColumnName("sort_order")
            .HasComment("子系統顯示順序，由小到大；導覽、清單與選單依此排列");
        entity.Property(subsystem => subsystem.PublicView).HasColumnName("public_view").HasDefaultValue(false)
            .HasComment("是否開放內部網路免登入查看；停用子系統時一併清除");
    }
}

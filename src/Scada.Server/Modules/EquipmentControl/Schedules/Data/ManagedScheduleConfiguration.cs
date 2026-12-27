using Scada.Server.Modules.DataImport.PointTable;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Scada.Server.Modules.EquipmentControl.Schedules;

internal sealed class ManagedScheduleConfiguration : IEntityTypeConfiguration<ManagedSchedule>
{
    public void Configure(EntityTypeBuilder<ManagedSchedule> schedule)
    {
        schedule.ToTable("scada_managed_schedules");
        schedule.Property(item => item.Revision).IsConcurrencyToken()
            .HasComment("修訂號，儲存時比對以偵測多人同時修改");
        schedule.Property(item => item.Draft).HasColumnType("jsonb")
            .HasComment("編輯中的草稿內容");
        schedule.Property(item => item.Published).HasColumnType("jsonb")
            .HasComment("已發布、實際執行的內容；未發布為空");
        schedule.Property(item => item.Id).HasComment("排程識別碼");
        schedule.Property(item => item.Enabled).HasComment("是否啟用");
        schedule.Property(item => item.EffectiveAt).HasComment("發布內容的生效時間");
        schedule.ToTable(table => table.HasComment("排程"));
    }
}

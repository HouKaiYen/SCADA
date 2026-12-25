using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Scada.Server.Modules.Points;
using Scada.Server.Modules.Site;

namespace Scada.Server.Modules.Alarms;

internal sealed class AlarmGroupConfiguration : IEntityTypeConfiguration<AlarmGroup>,
    IEntityTypeConfiguration<AlarmGroupMember>, IEntityTypeConfiguration<AlarmGroupRevision>
{
    public void Configure(EntityTypeBuilder<AlarmGroup> entity)
    {
        entity.ToTable("scada_alarm_groups", table => table.HasComment("警報群組：多個點位警報合併為一則警報"));
        entity.HasKey(item => item.RuleId).HasName("pk_alarm_groups");
        entity.Property(item => item.RuleId).HasColumnName("rule_id").ValueGeneratedNever()
            .HasComment("群組識別碼，同時是判斷此群組的警報規則（名稱、優先級、圖示存於規則）");
        entity.Property(item => item.Category).HasColumnName("category").HasMaxLength(80)
            .HasComment("自由分類，例如火警、故障；未分類為空");
        entity.Property(item => item.PageId).HasColumnName("page_id")
            .HasComment("所在頁面（例如樓層）；未指定或頁面已刪除為空");
        entity.Property(item => item.Position).HasColumnName("position")
            .HasComment("清單中的順序，由 0 起算");
        entity.HasOne<AlarmRule>().WithOne().HasForeignKey<AlarmGroup>(item => item.RuleId)
            .OnDelete(DeleteBehavior.Cascade).HasConstraintName("fk_alarm_groups_rule");
        entity.HasOne<SitePage>().WithMany().HasForeignKey(item => item.PageId)
            .OnDelete(DeleteBehavior.SetNull).HasConstraintName("fk_alarm_groups_page");
    }

    public void Configure(EntityTypeBuilder<AlarmGroupMember> entity)
    {
        entity.ToTable("scada_alarm_group_members", table => table.HasComment("警報群組成員"));
        entity.HasKey(item => item.Id).HasName("pk_alarm_group_members");
        entity.Property(item => item.Id).HasColumnName("id").UseIdentityAlwaysColumn()
            .HasComment("流水號");
        entity.Property(item => item.RuleId).HasColumnName("rule_id")
            .HasComment("所屬警報群組識別碼");
        entity.Property(item => item.PointId).HasColumnName("point_id")
            .HasComment("成員點位識別碼");
        entity.Property(item => item.Code).HasColumnName("code")
            .HasComment("多狀態點位的警報代碼；單一條件為空");
        entity.HasIndex(item => item.RuleId).HasDatabaseName("ix_alarm_group_members_rule");
        // 同一則點位警報只能在一個群組（代碼為空也視為相同）
        entity.HasIndex(item => new { item.PointId, item.Code }).IsUnique().AreNullsDistinct(false)
            .HasDatabaseName("ux_alarm_group_members_point");
        entity.HasOne<AlarmGroup>().WithMany().HasForeignKey(item => item.RuleId)
            .OnDelete(DeleteBehavior.Cascade).HasConstraintName("fk_alarm_group_members_group");
        entity.HasOne<Point>().WithMany().HasForeignKey(item => item.PointId)
            .OnDelete(DeleteBehavior.Cascade).HasConstraintName("fk_alarm_group_members_point");
    }

    public void Configure(EntityTypeBuilder<AlarmGroupRevision> entity)
    {
        entity.ToTable("scada_alarm_group_revision", table =>
        {
            table.HasComment("警報群組清單的版本（單列），整份儲存或成員點位刪除時遞增");
            table.HasCheckConstraint("ck_alarm_group_revision_singleton", "singleton");
        });
        entity.HasKey(item => item.Singleton).HasName("pk_alarm_group_revision");
        entity.Property(item => item.Singleton).HasColumnName("singleton").ValueGeneratedNever()
            .HasComment("固定為 true，確保只有一列");
        entity.Property(item => item.Revision).HasColumnName("revision")
            .HasComment("修訂號，儲存時比對以偵測多人同時修改");
        entity.HasData(new AlarmGroupRevision());
    }
}

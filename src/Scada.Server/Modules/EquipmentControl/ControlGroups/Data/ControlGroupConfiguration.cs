using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Scada.Server.Modules.Points;

namespace Scada.Server.Modules.EquipmentControl.ControlGroups;

internal sealed class ControlGroupConfiguration : IEntityTypeConfiguration<ControlGroup>
{
    public void Configure(EntityTypeBuilder<ControlGroup> groups)
    {
        groups.ToTable("scada_control_groups", table => table.HasComment("控制群組：連動與排程可一次套用的多台設備與各自的值"));
        groups.HasKey(item => item.Id).HasName("pk_control_groups");
        groups.Property(item => item.Id).HasColumnName("id").ValueGeneratedNever().HasComment("群組識別碼");
        groups.Property(item => item.Revision).HasColumnName("revision").IsConcurrencyToken()
            .HasComment("修訂號，儲存時比對以偵測多人同時修改");
        groups.Property(item => item.Name).HasColumnName("name").HasMaxLength(40).HasComment("群組名稱；不可重複");
        groups.HasIndex(item => item.Name).IsUnique().HasDatabaseName("ux_control_groups_name");
    }
}

internal sealed class ControlGroupMemberConfiguration : IEntityTypeConfiguration<ControlGroupMember>
{
    public void Configure(EntityTypeBuilder<ControlGroupMember> members)
    {
        members.ToTable("scada_control_group_members", table =>
        {
            table.HasComment("控制群組成員與各自套用時的值");
            table.HasCheckConstraint("ck_control_group_members_position", "position >= 0");
        });
        members.HasKey(item => new { item.GroupId, item.Position }).HasName("pk_control_group_members");
        members.Property(item => item.GroupId).HasColumnName("group_id").HasComment("群組識別碼");
        members.Property(item => item.Position).HasColumnName("position").HasComment("成員顯示順序，0 起算");
        members.Property(item => item.PointId).HasColumnName("point_id").HasComment("控制的點位；點位刪除後清空，成員失效");
        members.Property(item => item.Value).HasColumnName("value")
            .HasComment("套用時的值（顯示單位）：開關 0／1、無段調光 %、檔位與多狀態為寫入值、其他數值為工程值");
        members.Property(item => item.EquipmentName).HasColumnName("equipment_name")
            .HasComment("加入時的設備名稱，供指出失效的成員");
        members.Property(item => item.PointName).HasColumnName("point_name")
            .HasComment("加入時的點位名稱，供指出失效的成員");
        members.HasOne<ControlGroup>().WithMany().HasForeignKey(item => item.GroupId)
            .OnDelete(DeleteBehavior.Cascade).HasConstraintName("fk_control_group_members_group");
        members.HasOne<Point>().WithMany().HasForeignKey(item => item.PointId)
            .OnDelete(DeleteBehavior.SetNull).HasConstraintName("fk_control_group_members_point");
        members.HasIndex(item => item.PointId).HasDatabaseName("ix_control_group_members_point");
    }
}

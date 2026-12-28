using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Scada.Server.Modules.Alarms;

internal sealed class AlarmReactionConfiguration : IEntityTypeConfiguration<AlarmReaction>,
    IEntityTypeConfiguration<AlarmReactionRevision>
{
    public void Configure(EntityTypeBuilder<AlarmReaction> entity)
    {
        entity.ToTable("scada_alarm_reactions", table =>
        {
            table.HasComment("各警報等級發生時監控畫面的反應，全案場共用，固定三列");
            table.HasCheckConstraint("ck_alarm_reactions_level", "level IN ('重大', '一般', '提示')");
            table.HasCheckConstraint("ck_alarm_reactions_sound", "sound IN ('none', 'once', 'repeat')");
        });
        entity.HasKey(item => item.Level).HasName("pk_alarm_reactions");
        entity.Property(item => item.Level).HasColumnName("level").HasMaxLength(8)
            .HasComment("警報等級：重大、一般、提示；未分級比照一般");
        entity.Property(item => item.Popup).HasColumnName("popup")
            .HasComment("是否閃爍畫面並顯示通知");
        entity.Property(item => item.Sound).HasColumnName("sound").HasMaxLength(8)
            .HasComment("聲音：none 無、once 響一聲、repeat 持續響到確認");
        entity.Property(item => item.Jump).HasColumnName("jump")
            .HasComment("是否自動切到設備所在的圖控");
        entity.HasData(
            new AlarmReaction { Level = "重大", Popup = true, Sound = "repeat", Jump = true },
            new AlarmReaction { Level = "一般", Popup = true, Sound = "once", Jump = false },
            new AlarmReaction { Level = "提示", Popup = false, Sound = "none", Jump = false });
    }

    public void Configure(EntityTypeBuilder<AlarmReactionRevision> entity)
    {
        entity.ToTable("scada_alarm_reaction_revision", table =>
        {
            table.HasComment("警報反應設定的版本（單列），整份儲存時遞增");
            table.HasCheckConstraint("ck_alarm_reaction_revision_singleton", "singleton");
        });
        entity.HasKey(item => item.Singleton).HasName("pk_alarm_reaction_revision");
        entity.Property(item => item.Singleton).HasColumnName("singleton").ValueGeneratedNever()
            .HasComment("固定為 true，確保只有一列");
        entity.Property(item => item.Revision).HasColumnName("revision").IsConcurrencyToken()
            .HasComment("修訂號，儲存時比對以偵測多人同時修改");
        entity.HasData(new AlarmReactionRevision());
    }
}

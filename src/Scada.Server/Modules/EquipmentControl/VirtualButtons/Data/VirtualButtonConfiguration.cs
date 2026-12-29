using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Scada.Server.Modules.Site;

namespace Scada.Server.Modules.EquipmentControl.VirtualButtons;

internal sealed class VirtualButtonConfiguration : IEntityTypeConfiguration<VirtualButton>
{
    public void Configure(EntityTypeBuilder<VirtualButton> buttons)
    {
        buttons.ToTable("scada_virtual_buttons", table =>
        {
            table.HasComment("虛擬按鍵：放在圖控上，按下後觸發連動，也可被排程按下");
            table.HasCheckConstraint("ck_virtual_buttons_kind", "kind IN ('button', 'switch')");
            table.HasCheckConstraint("ck_virtual_buttons_scope",
                "(scope = 'page' AND page_id IS NOT NULL) OR (scope = 'subsystem' AND page_id IS NULL)");
        });
        buttons.HasKey(item => item.Id).HasName("pk_virtual_buttons");
        buttons.Property(item => item.Id).HasColumnName("id").ValueGeneratedNever().HasComment("按鍵識別碼");
        buttons.Property(item => item.Revision).HasColumnName("revision").IsConcurrencyToken()
            .HasComment("修訂號，儲存時比對以偵測多人同時修改");
        buttons.Property(item => item.Name).HasColumnName("name").HasMaxLength(40).HasComment("按鍵名稱；同一子系統內不可重複");
        buttons.Property(item => item.Kind).HasColumnName("kind").HasMaxLength(8)
            .HasComment("類型：button 按一下執行一次、switch 開與關各自觸發");
        buttons.Property(item => item.SubsystemId).HasColumnName("subsystem_id").HasMaxLength(32)
            .HasComment("所屬子系統，決定誰能按與顯示在哪個子系統");
        buttons.Property(item => item.Scope).HasColumnName("scope").HasMaxLength(9)
            .HasComment("顯示範圍：page 只在某一頁、subsystem 子系統所有頁面");
        buttons.Property(item => item.PageId).HasColumnName("page_id").HasComment("只在某一頁時的頁面；所有頁面為空");
        buttons.HasOne<SiteSubsystem>().WithMany().HasForeignKey(item => item.SubsystemId)
            .OnDelete(DeleteBehavior.Cascade).HasConstraintName("fk_virtual_buttons_subsystem");
        // page_id 為空時組合外鍵不檢查；子系統取消使用該頁面時專屬按鍵一併刪除
        buttons.HasOne<SiteSubsystemPage>().WithMany().HasForeignKey(item => new { item.SubsystemId, item.PageId })
            .OnDelete(DeleteBehavior.Cascade).HasConstraintName("fk_virtual_buttons_page");
        buttons.HasIndex(item => new { item.SubsystemId, item.Name }).IsUnique().HasDatabaseName("ux_virtual_buttons_name");
    }
}

internal sealed class VirtualButtonStateConfiguration : IEntityTypeConfiguration<VirtualButtonState>
{
    public void Configure(EntityTypeBuilder<VirtualButtonState> states)
    {
        states.ToTable("scada_virtual_button_states", table => table.HasComment("開關型按鍵目前的狀態；沒有資料列代表關"));
        states.HasKey(item => item.ButtonId).HasName("pk_virtual_button_states");
        states.Property(item => item.ButtonId).HasColumnName("button_id").ValueGeneratedNever().HasComment("按鍵識別碼");
        states.Property(item => item.On).HasColumnName("is_on").HasComment("最後一次切換為開或關");
        states.Property(item => item.ChangedBy).HasColumnName("changed_by").HasMaxLength(128).HasComment("最後切換的帳號、排程或連動規則");
        states.Property(item => item.ChangedAt).HasColumnName("changed_at").HasComment("最後切換時間");
        states.HasOne<VirtualButton>().WithOne().HasForeignKey<VirtualButtonState>(item => item.ButtonId)
            .OnDelete(DeleteBehavior.Cascade).HasConstraintName("fk_virtual_button_states_button");
    }
}

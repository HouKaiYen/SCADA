using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Scada.Server.Modules.ConfigVersions;

internal sealed class ConfigVersionConfiguration : IEntityTypeConfiguration<ConfigVersion>
{
    public void Configure(EntityTypeBuilder<ConfigVersion> entity)
    {
        entity.ToTable("scada_config_versions", table =>
        {
            table.HasComment("工程設定版本：整個案場工程設定在某個時間點的完整內容");
            table.HasCheckConstraint("ck_config_versions_name", "length(trim(name)) > 0");
            table.HasCheckConstraint("ck_config_versions_kind", "kind IN ('manual', 'auto')");
        });
        entity.HasKey(item => item.Id).HasName("pk_config_versions");
        entity.HasIndex(item => item.SavedAt).HasDatabaseName("ix_config_versions_saved_at");
        entity.Property(item => item.Id).HasColumnName("id").ValueGeneratedNever()
            .HasComment("版本識別碼");
        entity.Property(item => item.Name).HasColumnName("name").HasMaxLength(100)
            .HasComment("版本名稱");
        entity.Property(item => item.Note).HasColumnName("note").HasMaxLength(500)
            .HasComment("說明；未填為空");
        entity.Property(item => item.Kind).HasColumnName("kind").HasMaxLength(10)
            .HasComment("類型：manual 為人工儲存，auto 為退回前自動儲存");
        entity.Property(item => item.SavedBy).HasColumnName("saved_by").HasMaxLength(64)
            .HasComment("儲存者帳號");
        entity.Property(item => item.SavedAt).HasColumnName("saved_at")
            .HasComment("儲存時間");
        entity.Property(item => item.Structure).HasColumnName("structure").HasMaxLength(64)
            .HasComment("儲存當時設定資料表的結構版號，與目前不同時不可退回");
        entity.Property(item => item.Content).HasColumnName("content").HasColumnType("jsonb")
            .HasComment("各設定資料表的內容；不含密碼、歷史讀值與事件");
        entity.Property(item => item.CameraPasswords).HasColumnName("camera_passwords").HasColumnType("jsonb")
            .HasComment("以本機金鑰加密的攝影機密碼（資料表:識別碼 對應密文）；較早儲存的版本為空");
    }
}

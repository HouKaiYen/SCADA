using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Scada.Server.Modules.Equipment;

internal sealed class EquipmentAlarmCameraConfiguration : IEntityTypeConfiguration<EquipmentAlarmCamera>
{
    public void Configure(EntityTypeBuilder<EquipmentAlarmCamera> entity)
    {
        entity.ToTable("scada_equipment_alarm_cameras",
            table => table.HasComment("設備的警報位置畫面攝影機手動調整（加入或排除自動判斷的結果）"));
        entity.HasKey(camera => new { camera.EquipmentId, camera.CameraId }).HasName("pk_equipment_alarm_cameras");
        entity.Property(camera => camera.EquipmentId).HasColumnName("equipment_id").HasComment("設備識別碼");
        entity.Property(camera => camera.CameraId).HasColumnName("camera_id").HasMaxLength(64)
            .HasComment("圖控版面中的攝影機識別碼；攝影機刪除後忽略");
        entity.Property(camera => camera.Included).HasColumnName("included").HasComment("true 為手動加入，false 為手動排除");
        entity.HasOne<EquipmentItem>().WithMany().HasForeignKey(camera => camera.EquipmentId)
            .OnDelete(DeleteBehavior.Cascade).HasConstraintName("fk_equipment_alarm_cameras_equipment");
    }
}

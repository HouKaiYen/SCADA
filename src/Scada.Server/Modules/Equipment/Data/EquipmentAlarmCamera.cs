namespace Scada.Server.Modules.Equipment;

internal sealed record EquipmentAlarmCamera(Guid EquipmentId, string CameraId, bool Included);

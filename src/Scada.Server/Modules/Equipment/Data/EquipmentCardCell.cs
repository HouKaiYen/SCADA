namespace Scada.Server.Modules.Equipment;

/// <summary>設備卡片上一個點位區塊的位置（列、欄）；沒有任何格子時為預設排列。</summary>
internal sealed record EquipmentCardCell(Guid EquipmentId, int RowIndex, int ColumnIndex, Guid PointId);

import {
  canPin,
  defaultEquipmentIcon,
  hasOnOff,
  IconPicker,
  isPinned,
  type Equipment,
  type Point,
} from '@/features/equipment';

/** 設備在監控畫面的顯示方式：圖示、狀態點位與是否固定在平面圖旁。 */
export function EquipmentDisplayFields({
  equipment,
  points,
  onUpdate,
}: {
  equipment: Equipment;
  points: readonly Point[];
  onUpdate: (values: Partial<Equipment>) => void;
}) {
  return (
    <div className="equipment-display">
      <IconPicker
        label="設備圖示"
        value={equipment.icon}
        fallback={defaultEquipmentIcon(equipment.subsystemId)}
        onChange={(icon) => onUpdate({ icon })}
      />
      {equipment.subsystemId !== 'lighting' && (
        <label>
          狀態點位
          <select
            value={equipment.runPointId ?? ''}
            onChange={(event) =>
              onUpdate({ runPointId: event.target.value || undefined })
            }
          >
            <option value="">（無，圖示固定顯示停止）</option>
            {points
              .filter(
                (item) =>
                  !item.writable &&
                  (item.decode.kind === 'bitCombo' || hasOnOff(item)),
              )
              .map((item) => (
                <option key={item.id} value={item.id}>
                  {item.pointName || '（未命名）'}
                </option>
              ))}
          </select>
        </label>
      )}
      {canPin(equipment) && (
        <label className="equipment-pin">
          <input
            type="checkbox"
            checked={isPinned(equipment)}
            onChange={(event) => onUpdate({ pinned: event.target.checked })}
          />
          <span>
            顯示在平面圖旁
            <small>監控頁右側固定顯示這張卡片</small>
          </span>
        </label>
      )}
    </div>
  );
}

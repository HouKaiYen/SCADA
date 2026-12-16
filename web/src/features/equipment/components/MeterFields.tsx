import type { Equipment, EquipmentData, MeterKind } from '../model/equipment';
import { meterKindNames, meterSettings, missingItems } from '../model/meter';
import { ModuleOptions } from '@/features/communication';
import './meter.css';

/** 能源管理的表：類型與通訊模組；各項目的位址在點位表中選擇。 */
export function MeterFields({
  equipment,
  data,
  onChange,
}: {
  equipment: Equipment;
  data: EquipmentData;
  onChange: (meter: NonNullable<Equipment['meter']>) => void;
}) {
  const settings = meterSettings(equipment, data);
  const { kind, moduleId } = settings;
  const bound = data.points.some(
    (item) => item.equipmentId === equipment.id && item.meterItem,
  );
  const missing = missingItems(equipment, data.points).length;

  return (
    <section
      className="meter-fields"
      aria-label={`${meterKindNames[kind]}設定`}
    >
      <label>
        類型
        <select
          value={kind}
          disabled={bound}
          title={bound ? '已設定點位，取消勾選後才能變更類型' : undefined}
          onChange={(event) =>
            onChange({
              ...settings,
              kind: event.target.value as MeterKind,
              items: undefined,
            })
          }
        >
          {Object.entries(meterKindNames).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label>
        通訊模組
        <select
          value={moduleId}
          onChange={(event) =>
            onChange({ ...settings, moduleId: event.target.value })
          }
        >
          <ModuleOptions modules={data.modules} />
        </select>
      </label>
      <p className="hint" role="status">
        {missing
          ? `勾選的項目還有 ${missing} 項未選位址。`
          : '勾選的項目都已設定。其他迴路可用「複製設備」建立。'}
      </p>
    </section>
  );
}

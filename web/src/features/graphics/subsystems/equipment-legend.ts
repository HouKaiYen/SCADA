import type { FloorDevice } from '@/shared/floor-plan/types';
import {
  binaryLook,
  defaultEquipmentIcon,
  iconLabel,
  iconStateTexts,
} from '@/features/io/icons';
import type { Equipment } from '@/features/io/io';
import type { LegendItem } from '../GraphicBoard';

/** 依本頁實際使用的設備圖示組成圖例。 */
export function equipmentLegend(
  equipment: readonly Equipment[],
  devices: readonly FloorDevice[],
): LegendItem[] {
  const icons = new Map<string, LegendItem[]>();
  for (const { icon, subsystemId, runPointId } of equipment) {
    const kind = icon ?? defaultEquipmentIcon(subsystemId);
    const texts = runPointId && iconStateTexts(kind);
    const states = texts
      ? [false, true].flatMap((on, index) => {
          const look = binaryLook(kind, on);
          return look
            ? [{ ...look, label: `${iconLabel(kind)}：${texts[index]}` }]
            : [];
        })
      : [{ kind, state: 'stopped' as const, label: iconLabel(kind) }];
    // 同一圖示有狀態點位時，以雙狀態說明為準
    if (texts || !icons.has(kind)) icons.set(kind, states);
  }
  const first = [...icons.values()][0]?.[0];
  if (!first) return [];
  const { kind, state } = first;
  return [
    ...[...icons.values()].flat(),
    { kind, state, alarm: true, label: '紅框：有警報' },
    ...(devices.some(({ disarmed }) => disarmed !== undefined)
      ? [{ kind, state, disarmed: true, label: '虛線淡色：警報開關關閉' }]
      : []),
  ];
}

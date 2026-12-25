import type { FloorDevice } from '@/shared/floor-plan';
import {
  binaryLook,
  defaultEquipmentIcon,
  iconLabel,
  iconStateTexts,
  type Equipment,
} from '@/features/equipment';
import type { LegendItem } from '@/features/graphics/components/GraphicBoard';

/** 依本頁實際使用的設備圖示組成圖例；警報與離線的說明不論目前有無發生都列出。 */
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
    { kind, state, label: '未觸發、沒有警報' },
    {
      kind,
      state,
      alarm: 'unacknowledged',
      label: '已觸發、警報未確認',
    },
    {
      kind,
      state,
      alarm: 'acknowledged',
      label: '警報已確認、尚未復歸',
    },
    {
      kind,
      state,
      label: '警報已復歸但未確認：圖示恢復平時，請到「即時警報」確認',
    },
    { kind, state, offline: true, label: '通訊離線或資料無效' },
    { kind, state, disabled: true, label: '通訊已停用' },
    ...(devices.some(({ disarmed }) => disarmed !== undefined)
      ? [{ kind, state, disarmed: true, label: '虛線淡色：警報開關關閉' }]
      : []),
  ];
}

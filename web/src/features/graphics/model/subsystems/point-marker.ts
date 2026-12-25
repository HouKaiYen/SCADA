import type { FloorDevice } from '@/shared/floor-plan';

/** 另外放上平面圖的單一點位：只含該點位，圖示取自點位，位置與設備標記分開保存。 */
export function pointMarker(
  device: FloorDevice,
  pointId: string,
): FloorDevice | undefined {
  const point = device.points.find(({ id }) => id === pointId);
  return (
    point && {
      ...device,
      id: `point:${pointId}`,
      label: `${device.label} ${point.label}`,
      points: [point],
      iconSource: 'point',
      primaryPointId: undefined,
      controls: undefined,
      offlineControls: undefined,
      cardRows: undefined,
    }
  );
}

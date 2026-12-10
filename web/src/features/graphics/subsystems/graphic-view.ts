import { useState, type ReactNode } from 'react';
import type { FloorPlanImage } from '../../../shared/floor-plan/FloorPlan';
import type { MarkerPosition } from '../../../shared/floor-plan/marker-position';
import type { FloorDevice } from '../../../shared/floor-plan/types';
import type { SiteFloor } from '../../site/site-floors';
import type { PreviewSubsystem } from '../../subsystems/preview-subsystems';

export type MarkerPositions = Readonly<Record<string, MarkerPosition>>;

export type GraphicViewProps = {
  subsystem: PreviewSubsystem;
  floor: SiteFloor;
  /** 頁面的平面圖；監控頁沒有圖面時仍顯示設備與控制 */
  image?: FloorPlanImage;
  /** 沒有平面圖的說明 */
  notice?: ReactNode;
  editing: boolean;
  /** 本頁調整過的標記位置，未列出的設備使用預設位置 */
  positions: MarkerPositions;
  /** 工程區拖曳標記 */
  onMove?: (device: Pick<FloorDevice, 'id'>, position: MarkerPosition) => void;
  markerBaseSize: number;
  /** 標記下方顯示設備名稱 */
  showLabels: boolean;
  /** 工程區的圖控編輯面板 */
  editor?: ReactNode;
};

/** 套用調整過的標記位置。 */
export function placeDevices(
  devices: readonly FloorDevice[],
  positions: MarkerPositions,
): FloorDevice[] {
  return devices.map((device) => ({ ...device, ...positions[device.id] }));
}

/** 尚未擺放的設備依序排開，避免標記重疊。 */
export const spreadPosition = (index: number): MarkerPosition => ({
  x: 20 + (index % 4) * 20,
  y: 30 + (Math.floor(index / 4) % 4) * 18,
});

/** 各頁面各自保存的示範狀態。 */
export function useFloorState<T>(floorId: string, initial: T) {
  const [byFloor, setByFloor] = useState<Partial<Record<string, T>>>({});
  const value = byFloor[floorId] ?? initial;
  function update(next: T | ((current: T) => T)) {
    setByFloor((current) => {
      const previous = current[floorId] ?? initial;
      return {
        ...current,
        [floorId]:
          typeof next === 'function'
            ? (next as (current: T) => T)(previous)
            : next,
      };
    });
  }
  return [value, update] as const;
}

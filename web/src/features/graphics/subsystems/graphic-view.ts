import { useState, type ReactNode } from 'react';
import type { MarkerPosition } from '../../../shared/floor-plan/marker-position';
import type { FloorDevice } from '../../../shared/floor-plan/types';
import type { PreviewSubsystem } from '../../subsystems/preview-subsystems';

export type MarkerPositions = Readonly<Record<string, MarkerPosition>>;

export type GraphicViewProps = {
  subsystem: PreviewSubsystem;
  floor: number;
  editing: boolean;
  /** 本樓層調整過的標記位置，未列出的設備使用預設位置 */
  positions: MarkerPositions;
  /** 工程區拖曳標記 */
  onMove?: (device: Pick<FloorDevice, 'id'>, position: MarkerPosition) => void;
  markerBaseSize: number;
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

/** 將「排風機 EF-01」拆成名稱與編號。 */
export function assetParts(asset: string) {
  const index = asset.lastIndexOf(' ');
  return index < 0
    ? { label: asset, id: asset }
    : { label: asset.slice(0, index), id: asset.slice(index + 1) };
}

/** 各樓層各自保存的示範狀態。 */
export function useFloorState<T>(floor: number, initial: T) {
  const [byFloor, setByFloor] = useState<Partial<Record<number, T>>>({});
  const value = byFloor[floor] ?? initial;
  function update(next: T | ((current: T) => T)) {
    setByFloor((current) => {
      const previous = current[floor] ?? initial;
      return {
        ...current,
        [floor]:
          typeof next === 'function'
            ? (next as (current: T) => T)(previous)
            : next,
      };
    });
  }
  return [value, update] as const;
}

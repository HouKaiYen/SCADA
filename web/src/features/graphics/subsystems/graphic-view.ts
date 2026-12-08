import { useState, type ReactNode } from 'react';
import type { PreviewSubsystem } from '../../subsystems/preview-subsystems';

export type GraphicViewProps = {
  subsystem: PreviewSubsystem;
  floor: number;
  editing: boolean;
  /** 主要設備的水平位置（%），工程區可調整 */
  position: number;
  markerBaseSize: number;
  /** 工程區的圖控編輯面板 */
  editor?: ReactNode;
};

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

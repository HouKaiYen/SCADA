import { defaultMarkerBaseSize } from '@/shared/floor-plan/marker-scale';
import type { SiteFloor } from '@/features/site/site-floors';
import type { MarkerPositions } from './subsystems/graphic-view';

/** 位置依子系統與頁面保存，標記大小與文字顯示由子系統各頁面共用。 */
export type GraphicLayout = {
  readonly positions: MarkerPositions;
  readonly markerBaseSize: number;
  /** 標記下方顯示設備名稱 */
  readonly showLabels: boolean;
};

const positionsKey = (subsystemId: string, floor: SiteFloor) =>
  `scada-preview-marker-positions-${subsystemId}-${floor.id}`;
const sizeKey = (subsystemId: string) =>
  `scada-preview-marker-size-${subsystemId}`;
const labelsKey = (subsystemId: string) =>
  `scada-preview-marker-labels-${subsystemId}`;

function loadPositions(key: string): MarkerPositions {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? '{}');
    return value && typeof value === 'object' ? (value as MarkerPositions) : {};
  } catch {
    return {};
  }
}

export function loadMarkerSize(subsystemId: string): number {
  const size = Number(localStorage.getItem(sizeKey(subsystemId)));
  return Number.isFinite(size) && size > 0 ? size : defaultMarkerBaseSize;
}

export function saveMarkerSize(subsystemId: string, size: number) {
  localStorage.setItem(sizeKey(subsystemId), String(size));
}

export function loadGraphicLayout(
  subsystemId: string,
  floor: SiteFloor,
): GraphicLayout {
  return {
    positions: loadPositions(positionsKey(subsystemId, floor)),
    markerBaseSize: loadMarkerSize(subsystemId),
    showLabels: localStorage.getItem(labelsKey(subsystemId)) === 'true',
  };
}

export function saveGraphicLayout(
  subsystemId: string,
  floor: SiteFloor,
  { positions, markerBaseSize, showLabels }: GraphicLayout,
) {
  localStorage.setItem(
    positionsKey(subsystemId, floor),
    JSON.stringify(positions),
  );
  saveMarkerSize(subsystemId, markerBaseSize);
  localStorage.setItem(labelsKey(subsystemId), String(showLabels));
}

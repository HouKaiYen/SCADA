import { defaultMarkerBaseSize } from '../../shared/floor-plan/marker-scale';
import type { MarkerPositions } from './subsystems/graphic-view';

/** 位置依子系統與樓層保存，標記大小由子系統各樓層共用。 */
export type GraphicLayout = {
  readonly positions: MarkerPositions;
  readonly markerBaseSize: number;
};

const positionsKey = (subsystemId: string, floor: number) =>
  `scada-preview-marker-positions-${subsystemId}-${floor}F`;
const sizeKey = (subsystemId: string) =>
  `scada-preview-marker-size-${subsystemId}`;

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
  floor: number,
): GraphicLayout {
  return {
    positions: loadPositions(positionsKey(subsystemId, floor)),
    markerBaseSize: loadMarkerSize(subsystemId),
  };
}

export function saveGraphicLayout(
  subsystemId: string,
  floor: number,
  { positions, markerBaseSize }: GraphicLayout,
) {
  localStorage.setItem(
    positionsKey(subsystemId, floor),
    JSON.stringify(positions),
  );
  saveMarkerSize(subsystemId, markerBaseSize);
}

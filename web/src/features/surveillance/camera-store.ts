import type { MarkerPosition } from '../../shared/floor-plan/marker-position';
import { demoCameras, type Camera, type CameraView } from './cameras';

const key = (floor: number) => `scada-preview-cameras-${floor}F`;

function read(storageKey: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(storageKey) ?? 'null');
  } catch {
    return null;
  }
}

/** 尚未儲存過時為示範攝影機，並沿用先前版本調整過的位置與角度。 */
export function loadCameras(floor: number): Camera[] {
  const stored = read(key(floor));
  if (Array.isArray(stored)) return stored as Camera[];
  const positions = read(
    `scada-preview-marker-positions-surveillance-${floor}F`,
  ) as Record<string, MarkerPosition> | null;
  const views = read(
    `scada-preview-camera-views-surveillance-${floor}F`,
  ) as Record<string, CameraView> | null;
  return demoCameras(floor).map((camera) => ({
    ...camera,
    ...positions?.[camera.id],
    ...views?.[camera.id],
  }));
}

export function saveCameras(floor: number, cameras: readonly Camera[]) {
  localStorage.setItem(key(floor), JSON.stringify(cameras));
}

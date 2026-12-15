import type { MarkerPosition } from '@/shared/floor-plan/marker-position';
import { isDemoFloor } from '@/features/site/site-floor-store';
import type { SiteFloor } from '@/features/site/site-floors';
import { demoCameras, type Camera, type CameraView } from './cameras';

const key = ({ id }: SiteFloor) => `scada-preview-cameras-${id}`;

function read(storageKey: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(storageKey) ?? 'null');
  } catch {
    return null;
  }
}

/** 預設樓層的示範攝影機；自建頁面從空白開始。 */
export const defaultCameras = (floor: SiteFloor) =>
  isDemoFloor(floor.id) ? demoCameras(floor) : [];

/** 尚未儲存過時為示範攝影機，並沿用先前版本調整過的位置與角度。 */
export function loadCameras(floor: SiteFloor): Camera[] {
  const stored = read(key(floor));
  if (Array.isArray(stored)) return stored as Camera[];
  const positions = read(
    `scada-preview-marker-positions-surveillance-${floor.id}`,
  ) as Record<string, MarkerPosition> | null;
  const views = read(
    `scada-preview-camera-views-surveillance-${floor.id}`,
  ) as Record<string, CameraView> | null;
  return defaultCameras(floor).map((camera) => ({
    ...camera,
    ...positions?.[camera.id],
    ...views?.[camera.id],
  }));
}

export function saveCameras(floor: SiteFloor, cameras: readonly Camera[]) {
  localStorage.setItem(key(floor), JSON.stringify(cameras));
}

import type { MarkerPosition } from '../../shared/floor-plan/marker-position';
import type { CameraView } from './cameras';

/** 視角扇形長度占圖面寬度的比例；監視圖控的扇形與警報位置的判斷共用 */
export const coverageRatio = 0.13;

type Placed = MarkerPosition & CameraView & { readonly id: string };
type PlanSize = { readonly width: number; readonly height: number };

/** 攝影機是否照得到某個位置：距離不超過扇形長度，且方位在視角之內。位置以平面圖百分比表示。 */
export function covers(
  camera: MarkerPosition & CameraView,
  target: MarkerPosition,
  plan: PlanSize,
): boolean {
  const dx = ((target.x - camera.x) / 100) * plan.width;
  const dy = ((target.y - camera.y) / 100) * plan.height;
  const distance = Math.hypot(dx, dy);
  if (distance === 0) return true;
  if (distance > plan.width * coverageRatio + 1e-9) return false;
  // 0° 朝北、90° 朝東
  const bearing = (Math.atan2(dx, -dy) * 180) / Math.PI;
  const difference = Math.abs(
    ((((bearing - camera.bearing) % 360) + 540) % 360) - 180,
  );
  return difference <= camera.fieldOfView / 2 + 1e-9;
}

/** 警報位置畫面列出的攝影機：自動判斷照得到的，加上手動加入、扣除手動排除。 */
export function listedCameras<T extends Placed>(
  cameras: readonly T[],
  target: MarkerPosition,
  plan: PlanSize,
  adjust: {
    readonly include: readonly string[];
    readonly exclude: readonly string[];
  } = {
    include: [],
    exclude: [],
  },
): T[] {
  return cameras.filter(
    (camera) =>
      !adjust.exclude.includes(camera.id) &&
      (adjust.include.includes(camera.id) || covers(camera, target, plan)),
  );
}

export type CameraAdjust = {
  readonly include: readonly string[];
  readonly exclude: readonly string[];
};

/** 勾選或取消一台攝影機：自動判斷到的以排除表示取消，其他以加入表示勾選。 */
export function toggleCamera(
  adjust: CameraAdjust,
  id: string,
  auto: boolean,
  listed: boolean,
): CameraAdjust {
  const without = (ids: readonly string[]) => ids.filter((item) => item !== id);
  const include = without(adjust.include);
  const exclude = without(adjust.exclude);
  if (auto) return { include, exclude: listed ? exclude : [...exclude, id] };
  return { include: listed ? [...include, id] : include, exclude };
}

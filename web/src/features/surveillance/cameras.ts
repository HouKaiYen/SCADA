import type { MarkerPosition } from '@/shared/floor-plan/marker-position';
import { parseFloorLevel, type SiteFloor } from '@/features/site/site-floors';

/** bearing 為朝向（0° 朝北、90° 朝東），fieldOfView 為水平視角。 */
export type CameraView = {
  readonly bearing: number;
  readonly fieldOfView: number;
};
/** 一個影像來源；平面圖攝影機與電梯車廂監視器共用。 */
export type VideoSource = {
  readonly id: string;
  readonly name: string;
  /** 不含帳號密碼的影像連結；空白為尚未設定 */
  readonly url: string;
  readonly username: string;
  /** 密碼不存於瀏覽器，只記錄是否已設定 */
  readonly hasPassword: boolean;
  /** 預覽用：模擬影像是否連線 */
  readonly online: boolean;
};
export type Camera = MarkerPosition & CameraView & VideoSource;

export const viewLimits = { min: 15, max: 150 };

export const cameraStatus = ({ url, online }: VideoSource) =>
  !url ? 'unset' : online ? 'online' : 'offline';

/** 示範攝影機，各頁面相同；連結為示意。 */
export function demoCameras(floor: SiteFloor): Camera[] {
  const subnet = Math.abs(parseFloorLevel(floor.id) ?? 1);
  return [
    { name: '走廊西側', x: 27, y: 58, bearing: 90, fieldOfView: 70 },
    { name: '走廊東側', x: 78, y: 60, bearing: 270, fieldOfView: 70 },
    { name: '電梯廳', x: 22, y: 74, bearing: 0, fieldOfView: 90 },
    { name: 'B 梯出入口', x: 42, y: 78, bearing: 315, fieldOfView: 60 },
  ].map((camera, index) => ({
    ...camera,
    id: `${floor.name}-CAM-0${index + 1}`,
    url: `rtsp://192.168.${subnet}.${index + 11}:554/stream1`,
    username: '',
    hasPassword: false,
    online: index !== 3,
  }));
}

export function newCamera(
  floor: SiteFloor,
  existing: readonly Camera[],
): Camera {
  let number = 1;
  const idOf = () => `${floor.name}-CAM-${String(number).padStart(2, '0')}`;
  while (existing.some(({ id }) => id === idOf())) number++;
  return {
    id: idOf(),
    name: '新攝影機',
    x: 50,
    y: 50,
    bearing: 0,
    fieldOfView: 70,
    url: '',
    username: '',
    hasPassword: false,
    online: true,
  };
}

/** 圖面標籤省略頁面名稱，例如「3F-CAM-01」顯示 CAM-01。 */
export const shortCameraId = (id: string) => id.replace(/^.*-(?=CAM-)/, '');

export function pointAt(
  center: MarkerPosition,
  range: number,
  bearing: number,
): MarkerPosition {
  const radians = (bearing * Math.PI) / 180;
  const round = (value: number) => Math.round(value * 100) / 100;
  return {
    x: round(center.x + range * Math.sin(radians)),
    y: round(center.y - range * Math.cos(radians)),
  };
}

const normalize = (angle: number) => ((angle % 360) + 360) % 360;

/** 從攝影機看向某點的朝向。 */
export const bearingTo = (center: MarkerPosition, point: MarkerPosition) =>
  normalize(
    (Math.atan2(point.x - center.x, center.y - point.y) * 180) / Math.PI,
  );

export function snapAngle(angle: number, coarse: boolean) {
  const step = coarse ? 15 : 1;
  return normalize(Math.round(angle / step) * step);
}

/** 邊線拖到 edge 方向時的視角。 */
export function viewAngle(bearing: number, edge: number, coarse: boolean) {
  const difference = Math.abs(normalize(edge - bearing + 180) - 180);
  const step = coarse ? 15 : 1;
  const angle = Math.round((difference * 2) / step) * step;
  return Math.min(viewLimits.max, Math.max(viewLimits.min, angle));
}

/** 視角扇形的 SVG 路徑。 */
export function coveragePath(
  center: MarkerPosition,
  range: number,
  { bearing, fieldOfView }: CameraView,
) {
  const start = pointAt(center, range, bearing - fieldOfView / 2);
  const end = pointAt(center, range, bearing + fieldOfView / 2);
  return `M ${center.x} ${center.y} L ${start.x} ${start.y} A ${range} ${range} 0 0 1 ${end.x} ${end.y} Z`;
}

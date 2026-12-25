import type { MarkerPosition } from '@/shared/floor-plan';

/** bearing 為朝向（0° 朝北、90° 朝東），fieldOfView 為水平視角。 */
export type CameraView = {
  readonly bearing: number;
  readonly fieldOfView: number;
};
/** 一個影像來源；平面圖攝影機與電梯車廂監視器共用。 */
export type VideoSource = {
  readonly id: string;
  /** 畫面上的短編號，例如 CAM-01、車廂 */
  readonly code: string;
  readonly name: string;
  readonly revision: number;
  /** 是否已設定來源；監控使用者只看得到這個，連結與帳號為空白 */
  readonly configured: boolean;
  /** 攝影機是否連得上；尚未檢查或無法判斷時為 null */
  readonly online: boolean | null;
  /** 不含帳號密碼的影像連結；空白為尚未設定 */
  readonly url: string;
  readonly username: string;
  /** 伺服器是否已保存密碼；密碼本身不會傳回 */
  readonly hasPassword: boolean;
  /** 這次編輯輸入的密碼：未提供為沿用，空白為清除 */
  readonly password?: string;
};
export type Camera = MarkerPosition &
  CameraView &
  VideoSource & { readonly number: number };

export const viewLimits = { min: 15, max: 150 };

/** 播放位址；車廂監視器以電梯的識別碼播放。 */
export const playlistOf = ({ id }: VideoSource) =>
  `/api/cameras/${id}/index.m3u8`;

/** 圖面與清單上的說明；有影像時為 undefined。 */
export const noVideo = ({ configured, online }: VideoSource) =>
  !configured ? '未設定來源' : online === false ? '影像中斷' : undefined;

export const codeOf = (number: number) =>
  `CAM-${String(number).padStart(2, '0')}`;

/** 新攝影機先用下一個可用編號，儲存時由伺服器確定。 */
export function newCamera(id: string, existing: readonly Camera[]): Camera {
  let number = 1;
  while (existing.some((camera) => camera.number === number)) number++;
  return {
    id,
    code: codeOf(number),
    number,
    revision: 0,
    name: '新攝影機',
    x: 50,
    y: 50,
    bearing: 0,
    fieldOfView: 70,
    configured: false,
    online: null,
    url: '',
    username: '',
    hasPassword: false,
  };
}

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

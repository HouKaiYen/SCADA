import type { Equipment, EquipmentData } from '@/features/equipment';
import type { VideoSource } from '@/features/surveillance/cameras';

/** 各電梯的車廂監視器，以設備 id 對應。 */
export type ElevatorCameras = Readonly<Record<string, VideoSource>>;

const key = 'scada-preview-elevator-cameras';

const defaultCamera = ({ id, name }: Equipment): VideoSource => ({
  id: '車廂',
  name,
  // 示範電梯附示意連結，其餘由工程人員設定
  url: id === 'elv-1' ? 'rtsp://192.168.30.21:554/stream1' : '',
  username: '',
  hasPassword: false,
  online: true,
});

export const elevatorsOf = ({ equipment }: EquipmentData) =>
  equipment.filter(({ subsystemId }) => subsystemId === 'elevator');

export function loadElevatorCameras(data: EquipmentData): ElevatorCameras {
  let stored: Partial<Record<string, VideoSource>> = {};
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? '{}');
    if (value && typeof value === 'object')
      stored = value as Partial<Record<string, VideoSource>>;
  } catch {
    // 資料損壞時使用預設
  }
  return Object.fromEntries(
    elevatorsOf(data).map((equipment) => [
      equipment.id,
      {
        ...(stored[equipment.id] ?? defaultCamera(equipment)),
        // 設備改名後跟著更新
        name: equipment.name,
      },
    ]),
  );
}

export function saveElevatorCameras(cameras: ElevatorCameras) {
  localStorage.setItem(key, JSON.stringify(cameras));
}

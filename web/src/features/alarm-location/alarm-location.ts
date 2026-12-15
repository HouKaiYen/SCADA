import { loadGraphicLayout } from '@/features/graphics/graphic-layout-store';
import { spreadPosition } from '@/features/graphics/subsystems/graphic-view';
import { placedOn } from '@/features/io/equipment-pages';
import { isFirePanel } from '@/features/io/fire-panel';
import type { Equipment, IoData } from '@/features/io/io';
import { loadSiteConfig } from '@/features/site/site-floor-store';
import { planSizeOf, planWidth } from '@/features/site/site-plan';
import { covers, listedCameras } from '@/features/surveillance/camera-coverage';
import { loadCameras } from '@/features/surveillance/camera-store';
import { subsystems } from '@/features/subsystems/preview-subsystems';

/** 沒有平面圖時以預設圖面大小判斷攝影機（與示範圖相同比例） */
const defaultSize = { width: planWidth, height: Math.round(planWidth * 0.713) };

/**
 * 警報位置：設備所在頁面、設備在該頁圖控上的位置（未擺放時與圖控相同的預設排列），
 * 以及同頁攝影機中照得到它的（含手動加入、排除）。
 */
export function locationOf(equipment: Equipment, data: IoData) {
  const floor = loadSiteConfig(subsystems.map(({ id }) => id)).floors.find(
    ({ id }) => id === equipment.floorId,
  );
  if (!floor) return undefined;
  const here = { subsystemId: equipment.subsystemId, pageId: floor.id };
  const index = data.equipment
    .filter((item) => placedOn(item, here) && !isFirePanel(item))
    .findIndex(({ id }) => id === equipment.id);
  const position =
    loadGraphicLayout(equipment.subsystemId, floor).positions[equipment.id] ??
    spreadPosition(Math.max(0, index));
  const size = floor.plan ? planSizeOf(floor.plan) : defaultSize;
  const cameras = loadCameras(floor);
  return {
    floor,
    position,
    size,
    cameras,
    /** 自動判斷照得到的攝影機 */
    autoIds: new Set(
      cameras
        .filter((camera) => covers(camera, position, size))
        .map(({ id }) => id),
    ),
    listed: listedCameras(cameras, position, size, equipment.alarmCameras),
  };
}

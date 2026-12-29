import { loadGraphicLayout } from '@/features/graphics';
import { spreadPosition } from '@/features/graphics';
import {
  placedOn,
  isBoardHome,
  type Equipment,
  type EquipmentData,
} from '@/features/equipment';
import { currentSiteConfig, planSizeOf, planWidth } from '@/features/site';
import { type Camera, covers, listedCameras } from '@/features/cameras';

/** 沒有平面圖時以預設圖面大小判斷攝影機（與示範圖相同比例） */
const defaultSize = { width: planWidth, height: Math.round(planWidth * 0.713) };

/**
 * 警報位置：設備所在頁面、設備在該頁圖控上的位置（未擺放時與圖控相同的預設排列），
 * 以及同頁攝影機中照得到它的（含手動加入、排除）。
 */
export function locationOf(
  equipment: Equipment,
  data: EquipmentData,
  cameras: readonly Camera[],
) {
  const floor = currentSiteConfig().pages.find(
    ({ id }) => id === equipment.pageId,
  );
  // 所在頁面是點位總表的設備沒有平面圖位置
  if (!floor || isBoardHome(equipment)) return undefined;
  const here = { subsystemId: equipment.subsystemId, pageId: floor.id };
  const index = data.equipment
    .filter((item) => placedOn(item, here))
    .findIndex(({ id }) => id === equipment.id);
  const position =
    loadGraphicLayout(equipment.subsystemId, floor).positions[equipment.id] ??
    spreadPosition(Math.max(0, index));
  const size = floor.plan ? planSizeOf(floor.plan) : defaultSize;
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

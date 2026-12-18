import {
  loadCommunicationData,
  saveBacnetData,
  type ReadFault,
} from '@/features/communication';
import type { EquipmentData, Point } from '../model/equipment';
import { mergeExtras, saveExtras, splitExtras } from './equipment-extras-store';
import { currentEquipmentState } from './equipment-snapshot';
import { stageEquipmentSync } from './equipment-sync';

/**
 * 設備與點位：伺服器保存的內容（`EquipmentGate` 載入後同步讀取）加上瀏覽器暫存的額外欄位，
 * 連同通訊的模組與位址（Modbus 取自伺服器、BACnet 取自瀏覽器）。
 */
export function loadEquipmentData(): EquipmentData {
  const { equipment, points } = currentEquipmentState();
  return {
    ...loadCommunicationData(),
    ...mergeExtras({ equipment: [...equipment], points: [...points] }),
  };
}

/**
 * 修改立即生效：設備與點位先暫存，該項修改完成（離開欄位、選定、按下按鈕）時送到伺服器；BACnet 的通訊資料與伺服器還沒有的額外欄位存瀏覽器。
 * Modbus 的連線、模組與位址由通訊頁以 `syncModbus` 送出，需先於引用它們的點位。
 */
export function saveEquipmentData({
  modules,
  addresses,
  equipment,
  points,
}: EquipmentData) {
  saveBacnetData({ modules, addresses });
  const { extras } = splitExtras({ equipment, points });
  saveExtras(extras);
  stageEquipmentSync({ equipment, points });
}

/**
 * 點位目前的讀值（以點位識別碼為鍵），由監控畫面快照寫入；畫面同步讀取。
 * 名稱沿用預覽時期的 demoReadings，待即時推送接上後改名。
 */
export const demoReadings: Record<string, number | string> = {};

/** 讀值品質不是正常的點位（通訊中斷、無法判定、尚無資料、未啟用），畫面顯示離線。 */
export const offlinePoints: Record<string, true> = {};

/**
 * 點位是否在線上：有通訊模組資料時（工程人員）看模組的連線，沒有時（操作員）看讀值品質；
 * 兩者任一不正常都視為離線。
 */
export function pointOnline(point: Point, data: EquipmentData) {
  if (offlinePoints[point.id]) return false;
  if (data.modules.length === 0) return true;
  const moduleId = data.addresses.find(
    ({ id }) => id === point.addressId,
  )?.moduleId;
  return data.modules.find(({ id }) => id === moduleId)?.online ?? false;
}

/** 以快照的讀值取代目前的讀值。 */
export function applyReadings(
  readings: Readonly<Record<string, number | string>>,
  offline: readonly string[],
) {
  for (const key of Object.keys(demoReadings)) delete demoReadings[key];
  Object.assign(demoReadings, readings);
  for (const key of Object.keys(offlinePoints)) delete offlinePoints[key];
  for (const id of offline) offlinePoints[id] = true;
}
export const demoReadFaults: Readonly<Record<string, ReadFault>> = {};

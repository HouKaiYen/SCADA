import {
  loadCommunicationData,
  saveBacnetData,
  type ReadFault,
} from '@/features/communication';
import type { EquipmentData } from '../model/equipment';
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
 * 預覽用的讀值與讀取失敗示範；設備與點位改存伺服器後沒有示範資料，
 * 待監控讀值改接後端（add-frontend-data-layer 3.5）後移除。
 */
export const demoReadings: Readonly<Record<string, number | string>> = {};
export const demoReadFaults: Readonly<Record<string, ReadFault>> = {};

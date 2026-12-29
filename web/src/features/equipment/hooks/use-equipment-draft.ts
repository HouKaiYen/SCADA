import { useState } from 'react';
import { loadEquipmentData, saveEquipmentData } from '../api/equipment-store';
import { type EquipmentData } from '../model/equipment';

/** 工程頁面編輯中的設備資料：改了立即儲存。 */
export function useEquipmentDraft() {
  const [data, setData] = useState(loadEquipmentData);
  function change(next: EquipmentData) {
    setData(next);
    saveEquipmentData(next);
  }
  /** 伺服器端變更（例如匯入）重新讀取後，換成最新的資料 */
  const reload = () => setData(loadEquipmentData());
  return { data, change, reload };
}

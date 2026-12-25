import { useMemo } from 'react';
import { currentEquipmentState } from '../api/equipment-snapshot';
import { loadEquipmentData } from '../api/equipment-store';

/**
 * 監控畫面的設備與點位：監控快照換掉內容後，下一次重繪就取得新的設備，
 * 讓另外放置的對象不必重新整理就出現。
 */
export function useEquipmentData() {
  const state = currentEquipmentState();
  // eslint-disable-next-line react-hooks/exhaustive-deps -- 內容由 state 決定
  return useMemo(() => loadEquipmentData(), [state]);
}

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useScreenSubscription } from '@/shared/realtime';
import {
  applyScreenChanges,
  equipmentScreen,
  equipmentScreenQuery,
} from '../api/screen-queries';
import type { Equipment } from '../model/equipment';

/**
 * 工程區預覽設備時持續接收實際讀值；讀值存在共用的讀值表，套用後重新繪製使用的畫面。
 * 讀不到時不影響編輯，預覽自行顯示無讀值的原因。
 */
export function useEquipmentReadings(equipment: Equipment | undefined) {
  const screen = equipment ? equipmentScreen(equipment) : null;
  const snapshot = useQuery(equipmentScreenQuery(screen));
  const [, setPushes] = useState(0);
  useScreenSubscription(screen, {
    onChanges: ({ changes }) => {
      if (applyScreenChanges(changes)) setPushes((count) => count + 1);
    },
    onSnapshotRequired: () => {
      if (screen) void snapshot.refetch();
    },
  });
}

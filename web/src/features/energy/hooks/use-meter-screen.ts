import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { sessionQuery } from '@/features/auth';
import {
  applyScreenChanges,
  meterScreen,
  meterScreenQuery,
  useServerEquipment,
  type MeterKind,
} from '@/features/equipment';
import { useScreenSubscription } from '@/shared/realtime';

/** 載入電表頁或水表頁並持續接收讀值；讀值存在共用的讀值表，套用後重新繪製使用的畫面。 */
export function useMeterScreen(kind: MeterKind) {
  const { data: session } = useQuery(sessionQuery);
  const screen = useQuery({
    ...meterScreenQuery(kind, useServerEquipment(session)),
    enabled: session !== undefined,
  });
  const [, setPushes] = useState(0);
  useScreenSubscription(meterScreen(kind), {
    onChanges: ({ changes }) => {
      if (applyScreenChanges(changes)) setPushes((count) => count + 1);
    },
    onSnapshotRequired: () => void screen.refetch(),
  });
  return screen;
}

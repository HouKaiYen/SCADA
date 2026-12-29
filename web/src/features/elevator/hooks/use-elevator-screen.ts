import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { sessionQuery } from '@/features/auth';
import {
  applyScreenChanges,
  subsystemScreen,
  subsystemScreenQuery,
  useServerEquipment,
} from '@/features/equipment';
import { useScreenSubscription } from '@/shared/realtime';
import { elevatorSubsystem } from '../api/elevator-cameras';

/** 載入全部電梯並持續接收讀值；讀值存在共用的讀值表，套用後重新繪製使用的畫面。 */
export function useElevatorScreen() {
  const { data: session } = useQuery(sessionQuery);
  const screen = useQuery({
    ...subsystemScreenQuery(elevatorSubsystem, useServerEquipment(session)),
    enabled: session !== undefined,
  });
  const [, setPushes] = useState(0);
  useScreenSubscription(subsystemScreen(elevatorSubsystem), {
    onChanges: ({ changes }) => {
      if (applyScreenChanges(changes)) setPushes((count) => count + 1);
    },
    onSnapshotRequired: () => void screen.refetch(),
  });
  return screen;
}

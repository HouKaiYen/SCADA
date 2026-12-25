import { expect, it } from 'vitest';
import { applyCommunicationState } from '@/features/communication';
import { resetIdentityStores } from '@/shared/api';
import { applyEquipmentState } from './equipment-snapshot';
import {
  applyArming,
  applyReadings,
  armingStates,
  liveReadings,
  loadEquipmentData,
} from './equipment-store';

it('換身分後不留下前一位載入的設備、點位、位址與讀值', () => {
  applyCommunicationState({
    connections: [],
    modules: [],
    addresses: [{ id: 'a' }],
  } as never);
  applyEquipmentState({
    equipment: [{ id: 'ir', name: '大廳紅外線' }],
    points: [{ id: 'p', equipmentId: 'ir' }],
    revisions: {},
  } as never);
  applyReadings({ p: 1 }, []);
  applyArming({ p: { armed: true } } as never);

  resetIdentityStores();

  const { equipment, points, addresses } = loadEquipmentData();
  expect({ equipment, points, addresses }).toEqual({
    equipment: [],
    points: [],
    addresses: [],
  });
  expect(liveReadings).toEqual({});
  expect(armingStates).toEqual({});
});

// @vitest-environment jsdom
import { cleanup, renderHook } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { applyEquipmentState } from '../api/equipment-snapshot';
import { useEquipmentData } from './use-equipment-data';

afterEach(cleanup);

it('快照重新讀取後，畫面重繪時取得新的設備；內容未換時沿用同一份', () => {
  applyEquipmentState({ equipment: [], points: [], revisions: {} });
  const { result, rerender } = renderHook(useEquipmentData);
  const first = result.current;
  rerender();
  expect(result.current).toBe(first);
  applyEquipmentState({
    equipment: [{ id: 'e', name: '泵', subsystemId: 'fire', pageId: 'p' }],
    points: [],
    revisions: {},
  });
  rerender();
  expect(result.current.equipment.map(({ id }) => id)).toEqual(['e']);
});

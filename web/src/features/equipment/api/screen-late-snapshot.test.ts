// @vitest-environment jsdom
import { QueryClient } from '@tanstack/react-query';
import { afterEach, expect, it, vi } from 'vitest';
import { equipmentQuery } from './equipment-queries';
import {
  applyEquipmentState,
  currentEquipmentState,
} from './equipment-snapshot';
import { pageScreensQuery } from './screen-queries';

afterEach(() => {
  vi.restoreAllMocks();
  applyEquipmentState({ equipment: [], points: [], revisions: {} });
});

const snapshot = {
  screen: 'page:hvac:p1',
  equipment: [
    { id: 'pump', name: '快照', subsystemId: 'hvac', pageId: 'p1', points: [] },
  ],
  samples: [],
  arming: [],
};

/** 讀取監控快照，回應前可先做別的事 */
async function readScreen(beforeResponse: (client: QueryClient) => void) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
    await Promise.resolve();
    beforeResponse(client);
    return Response.json(snapshot);
  });
  await client.fetchQuery(pageScreensQuery('hvac', ['p1'], true));
}

it('沒有完整資料時以監控快照的設備顯示', async () => {
  await readScreen(() => undefined);
  expect(currentEquipmentState().equipment.map(({ name }) => name)).toEqual([
    '快照',
  ]);
});

it('讀取途中完整資料先載入時，晚到的快照不改變內容', async () => {
  const complete = {
    equipment: [
      { id: 'pump', name: '完整', subsystemId: 'hvac', pageId: 'p1' },
    ],
    points: [],
    revisions: { pump: 3 },
  } as never;
  await readScreen((client) => {
    applyEquipmentState(complete);
    client.setQueryData(equipmentQuery.queryKey, complete);
  });
  expect(currentEquipmentState()).toBe(complete);
});

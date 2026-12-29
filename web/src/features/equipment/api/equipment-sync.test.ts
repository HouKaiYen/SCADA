// @vitest-environment jsdom
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { emptyAlarm } from '../model/point-draft';
import { type Equipment, type Point } from '../model/equipment';
import { applyEquipmentState } from './equipment-snapshot';
import {
  flushStagedSync,
  getSyncStatus,
  queueEquipmentSync,
  stageEquipmentSync,
  registerEquipmentRefetch,
  reloadFromServer,
} from './equipment-sync';

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const equipment: Equipment = {
  id: 'e1',
  name: '設備',
  subsystemId: 'hvac',
  pageId: 'page-1',
};
const point = (id: string, extra: Partial<Point> = {}): Point => ({
  id,
  addressId: `a-${id}`,
  equipmentId: 'e1',
  pointName: id,
  writable: false,
  decode: { kind: 'bit' },
  offText: '停止',
  onText: '運轉',
  unit: '',
  alarm: emptyAlarm,
  ...extra,
});

const idle = () => new Promise((resolve) => setTimeout(resolve, 50));

function start() {
  applyEquipmentState({
    equipment: [equipment],
    points: [point('p1'), point('p2')],
    revisions: { e1: 1 },
  });
  const refetch = vi.fn(() => Promise.resolve());
  registerEquipmentRefetch(refetch);
  return refetch;
}

const edited = {
  equipment: [equipment],
  points: [point('p1'), point('p2', { unit: 'x' })],
};

describe('設備與點位的同步結果', () => {
  it('暫存的修改在送出前不傳到伺服器；多次暫存只送出最後一次', async () => {
    start();
    const bodies: unknown[] = [];
    server.use(
      http.put('*/api/equipment/e1/points', async ({ request }) => {
        bodies.push(await request.json());
        return HttpResponse.json({ revision: 2 });
      }),
    );
    for (const unit of ['x', 'xy', 'xyz'])
      stageEquipmentSync({
        equipment: [equipment],
        points: [point('p1'), point('p2', { unit })],
      });
    await idle();
    expect(bodies).toHaveLength(0);
    expect(getSyncStatus().pending).toBe(0);

    flushStagedSync();
    await idle();
    expect(bodies).toHaveLength(1);
    expect(JSON.stringify(bodies[0])).toContain('xyz');

    flushStagedSync();
    await idle();
    expect(bodies).toHaveLength(1);
  });

  it('點位被拒絕時保留畫面內容，問題記在點位上，並重新讀取伺服器內容', async () => {
    const refetch = start();
    server.use(
      http.put('*/api/equipment/e1/points', () =>
        HttpResponse.json(
          { errors: { 'points[1].addressId': ['位址已被使用'] } },
          {
            status: 400,
            headers: { 'Content-Type': 'application/problem+json' },
          },
        ),
      ),
    );
    const epoch = getSyncStatus().epoch;
    queueEquipmentSync(edited);
    await idle();
    const status = getSyncStatus();
    expect(status.problems).toEqual([
      {
        equipmentId: 'e1',
        pointId: 'p2',
        field: 'addressId',
        message: '位址已被使用',
      },
    ]);
    expect(status.epoch).toBe(epoch);
    expect(status.pending).toBe(0);
    expect(refetch).toHaveBeenCalled();
  });

  it('下一次修改送出成功後，問題就清掉', async () => {
    start();
    server.use(
      http.put('*/api/equipment/e1/points', () =>
        HttpResponse.json({ revision: 2 }),
      ),
    );
    queueEquipmentSync(edited);
    await idle();
    expect(getSyncStatus().problems).toEqual([]);
    expect(getSyncStatus().error).toBeUndefined();
  });

  it('被他人更新（409）時保留畫面內容、不重新讀取，按重新讀取才換成伺服器內容', async () => {
    const refetch = start();
    server.use(
      http.put('*/api/equipment/e1/points', () =>
        HttpResponse.json(
          { code: 'revisionConflict', detail: '設定已被其他人更新' },
          {
            status: 409,
            headers: { 'Content-Type': 'application/problem+json' },
          },
        ),
      ),
    );
    const epoch = getSyncStatus().epoch;
    queueEquipmentSync(edited);
    await idle();
    expect(getSyncStatus()).toMatchObject({
      conflict: true,
      error: '設定已被其他人更新',
      epoch,
    });
    expect(refetch).not.toHaveBeenCalled();

    await reloadFromServer();
    expect(refetch).toHaveBeenCalled();
    expect(getSyncStatus()).toMatchObject({
      conflict: false,
      epoch: epoch + 1,
    });
    expect(getSyncStatus().error).toBeUndefined();
  });

  it('被他人取得編輯登記（lockedByOther）時同樣保留修改，並記下是誰', async () => {
    const refetch = start();
    server.use(
      http.put('*/api/equipment/e1/points', () =>
        HttpResponse.json(
          {
            code: 'lockedByOther',
            detail: '「李先生」正在編輯此設備，請等對方完成。',
            users: { user: '李先生' },
          },
          {
            status: 409,
            headers: { 'Content-Type': 'application/problem+json' },
          },
        ),
      ),
    );
    const epoch = getSyncStatus().epoch;
    queueEquipmentSync(edited);
    await idle();
    expect(getSyncStatus()).toMatchObject({
      conflict: true,
      lockedBy: '李先生',
      epoch,
    });
    expect(refetch).not.toHaveBeenCalled();

    await reloadFromServer();
    expect(getSyncStatus().lockedBy).toBeUndefined();
  });

  it('其他失敗維持原做法：列出原因並以伺服器內容重新載入畫面', async () => {
    const refetch = start();
    server.use(
      http.put(
        '*/api/equipment/e1/points',
        () => new HttpResponse(null, { status: 500 }),
      ),
    );
    const epoch = getSyncStatus().epoch;
    queueEquipmentSync(edited);
    await idle();
    expect(getSyncStatus().epoch).toBe(epoch + 1);
    expect(getSyncStatus().error).toBeTruthy();
    expect(refetch).toHaveBeenCalled();
  });
});

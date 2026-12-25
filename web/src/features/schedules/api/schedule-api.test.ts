import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { createApiClient } from '@/shared/api';
import {
  deleteSchedule,
  isStale,
  loadSchedules,
  publishSchedule,
  saveDraft,
  scheduleFailure,
  setScheduleEnabled,
} from './schedule-api';

const base = 'http://scada.test';
const client = createApiClient(base);
const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const definition = {
  name: '保全區上下班',
  mode: 'weekly',
  days: [1],
  targets: [{ pointId: 'pir', kind: 'arming' }],
  entries: [
    { time: '08:00', nextDay: false, actions: [{ target: 0, op: 'disarm' }] },
  ],
  holidays: [],
};
const preview = {
  mode: 'weekly' as const,
  days: [1],
  targets: [{ pointId: 'pir', arming: true }],
  entries: [{ time: '08:00', values: [0] }],
  holidays: [],
};
const path = base + '/api/control/schedules/s1';
const failure = async (action: Promise<unknown>) => {
  try {
    await action;
  } catch (error) {
    return error;
  }
  throw new Error('應該失敗');
};

describe('排程清單', () => {
  it('讀取草稿、發布版本、對象與下次執行', async () => {
    server.use(
      http.get(base + '/api/control/schedules', () =>
        HttpResponse.json([
          {
            id: 's1',
            revision: 2,
            enabled: true,
            draft: definition,
            published: definition,
            hasUnpublishedChanges: false,
            targets: [
              {
                kind: 'arming',
                pointId: 'pir',
                name: '3F 保全區－紅外線 A',
                subsystemId: 'safety',
                pageId: 'p1',
                valid: true,
              },
            ],
            next: {
              at: '2026-12-28T00:00:00Z',
              actions: [{ kind: 'arming', pointId: 'pir', value: 0 }],
            },
          },
          {
            id: '12345678-0000-0000-0000-000000000000',
            revision: 1,
            enabled: false,
            draft: { ...definition, name: undefined },
            published: null,
            hasUnpublishedChanges: true,
            targets: [],
            next: null,
          },
        ]),
      ),
    );
    const [first, second] = await loadSchedules(client);
    expect(first).toMatchObject({
      id: 's1',
      name: '保全區上下班',
      revision: 2,
      enabled: true,
      hasDraft: false,
      draft: preview,
      published: preview,
      targets: [{ pointId: 'pir', arming: true, valid: true }],
      next: {
        at: '2026-12-28T00:00:00Z',
        actions: [{ pointId: 'pir', arming: true, value: 0 }],
      },
    });
    expect(second.name).toBe('排程 12345678');
    expect(second.published).toBeUndefined();
    expect(second.next).toBeUndefined();
  });
});

describe('寫入', () => {
  it('儲存草稿、發布、啟停與刪除都帶修訂號', async () => {
    const seen: unknown[] = [];
    server.use(
      http.put(path + '/draft', async ({ request }) => {
        seen.push(await request.json());
        return HttpResponse.json({ id: 's1', revision: 4, enabled: false });
      }),
      http.post(path + '/revisions', ({ request }) => {
        seen.push(new URL(request.url).search);
        return HttpResponse.json(
          { id: 's1', revision: 5, enabled: false },
          { status: 201 },
        );
      }),
      http.patch(path, async ({ request }) => {
        seen.push([new URL(request.url).search, await request.json()]);
        return HttpResponse.json({ id: 's1', revision: 6, enabled: true });
      }),
      http.delete(path, ({ request }) => {
        seen.push(new URL(request.url).search);
        return new HttpResponse(null, { status: 204 });
      }),
    );
    expect(await saveDraft('s1', 3, '保全區上下班', preview, client)).toBe(4);
    expect(await publishSchedule('s1', 4, client)).toBe(5);
    await setScheduleEnabled('s1', 5, true, client);
    await deleteSchedule('s1', 6, client);
    expect(seen).toEqual([
      { revision: 3, definition },
      '?revision=4',
      ['?revision=5', { enabled: true }],
      '?revision=6',
    ]);
  });

  it('修訂號衝突或已被刪除視為他人已修改', async () => {
    server.use(
      http.patch(path, () => new HttpResponse(null, { status: 409 })),
      http.delete(path, () => new HttpResponse(null, { status: 404 })),
    );
    for (const action of [
      setScheduleEnabled('s1', 1, true, client),
      deleteSchedule('s1', 1, client),
    ]) {
      const error = await failure(action);
      expect(isStale(error)).toBe(true);
      expect(scheduleFailure(error)).toBe(
        '其他人已修改或刪除這筆排程，已重新讀取最新內容。',
      );
    }
  });

  it('伺服器的錯誤原因顯示出來；沒有原因與沒有權限各有說明', async () => {
    let body: object | null = { error: '時間列重複：18:00' };
    server.use(
      http.put(path + '/draft', () =>
        body
          ? HttpResponse.json(body, { status: 400 })
          : new HttpResponse(null, { status: 400 }),
      ),
      http.post(
        path + '/revisions',
        () => new HttpResponse(null, { status: 403 }),
      ),
    );
    const save = () => saveDraft('s1', 1, '甲', preview, client);
    expect(scheduleFailure(await failure(save()))).toBe('時間列重複：18:00');
    body = null;
    expect(scheduleFailure(await failure(save()))).toBe(
      '控制對象或動作無效，請檢查後再試。',
    );
    const forbidden = await failure(publishSchedule('s1', 1, client));
    expect(isStale(forbidden)).toBe(false);
    expect(scheduleFailure(forbidden)).toBe('沒有權限執行此操作');
  });
});

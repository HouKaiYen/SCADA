// @vitest-environment jsdom
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  loadBindings,
  loadResults,
  removeBinding,
  saveBinding,
} from './reliability-source';

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const at = (path: string) => new URL(path, window.location.href).href;

describe('可靠度伺服器資料', () => {
  it('點位代碼轉成畫面的字串；需重新選擇的設備沒有點位', async () => {
    server.use(
      http.get(at('/api/reliability/equipment'), () =>
        HttpResponse.json([
          {
            equipmentId: 'a',
            operatingPointId: 'p1',
            operatingValue: 1,
            faultPointId: 'p2',
            faultValue: 3,
            needsReselection: false,
          },
          {
            equipmentId: 'b',
            operatingPointId: null,
            operatingValue: null,
            faultPointId: null,
            faultValue: null,
            needsReselection: true,
          },
        ]),
      ),
    );
    expect(await loadBindings()).toEqual({
      a: {
        run: { pointId: 'p1', value: '1' },
        overload: { pointId: 'p2', value: '3' },
      },
      b: {},
    });
  });

  it('秒數換成分鐘並保留不足一分鐘的部分', async () => {
    server.use(
      http.get(at('/api/reliability/reports'), () =>
        HttpResponse.json([
          {
            equipmentId: 'a',
            operatingSeconds: 3600,
            overloadSeconds: 30,
            offlineSeconds: 120,
            needsReselection: false,
          },
          { equipmentId: 'b', needsReselection: true },
        ]),
      ),
    );
    expect(await loadResults()).toEqual([
      {
        equipmentId: 'a',
        accumulated: {
          runMinutes: 60,
          overloadMinutes: 0.5,
          offlineMinutes: 2,
        },
      },
      { equipmentId: 'b', accumulated: undefined },
    ]);
  });

  it('儲存送出運轉與過載的點位和代碼；移除已不存在的設定視為完成', async () => {
    let body: unknown;
    server.use(
      http.put(
        at('/api/reliability/equipment/a/binding'),
        async ({ request }) => {
          body = await request.json();
          return HttpResponse.json({});
        },
      ),
      http.delete(
        at('/api/reliability/equipment/a/binding'),
        () => new HttpResponse(null, { status: 404 }),
      ),
    );
    await saveBinding('a', {
      run: { pointId: 'p1', value: '1' },
      overload: { pointId: 'p2', value: '3' },
    });
    expect(body).toEqual({
      operatingPointId: 'p1',
      operatingValue: 1,
      faultPointId: 'p2',
      faultValue: 3,
    });
    await expect(removeBinding('a')).resolves.toBeUndefined();
  });
});

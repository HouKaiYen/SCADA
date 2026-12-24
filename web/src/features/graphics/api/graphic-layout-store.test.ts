// @vitest-environment jsdom
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  expect,
  test,
} from 'vitest';
import { ConflictError } from '@/shared/api';
import {
  fetchSubsystemGraphics,
  loadGraphicLayout,
  saveGraphicLayout,
  savePageLights,
  currentPageLayout,
} from './graphic-layout-store';

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const at = (path: string) => new URL(path, window.location.href).href;
const third = { id: 'page-3f', name: '3F', plan: null };
const fourth = { id: 'page-4f', name: '4F', plan: null };

type Saved = { version: number; positions: unknown[]; lights: unknown[] };
/** 模擬伺服器：保存各頁版面與子系統設定，版本不符回 409。 */
function fakeServer() {
  const layouts = new Map<string, Saved>();
  const settings = new Map<
    string,
    { revision: number; markerSize: number; showLabels: boolean }
  >();
  const puts: Saved[] = [];
  server.use(
    http.get(at('/api/subsystem-graphics/:subsystem/settings'), ({ params }) =>
      HttpResponse.json(
        settings.get(String(params.subsystem)) ?? {
          revision: 0,
          markerSize: 60,
          showLabels: false,
        },
      ),
    ),
    http.put(
      at('/api/subsystem-graphics/:subsystem/settings'),
      async ({ params, request }) => {
        const body = (await request.json()) as {
          revision: number;
          markerSize: number;
          showLabels: boolean;
        };
        const current = settings.get(String(params.subsystem));
        if ((current?.revision ?? 0) !== body.revision)
          return new HttpResponse(null, { status: 409 });
        const next = { ...body, revision: body.revision + 1 };
        settings.set(String(params.subsystem), next);
        return HttpResponse.json(next);
      },
    ),
    http.get(
      at('/api/subsystem-graphics/:subsystem/pages/:page'),
      ({ params }) =>
        HttpResponse.json(
          layouts.get(`${String(params.subsystem)}:${String(params.page)}`) ?? {
            version: 0,
            positions: [],
            lights: [],
          },
        ),
    ),
    http.put(
      at('/api/subsystem-graphics/:subsystem/pages/:page'),
      async ({ params, request }) => {
        const body = (await request.json()) as Saved;
        const key = `${String(params.subsystem)}:${String(params.page)}`;
        if ((layouts.get(key)?.version ?? 0) !== body.version)
          return new HttpResponse(null, { status: 409 });
        const next = { ...body, version: body.version + 1 };
        layouts.set(key, next);
        puts.push(next);
        return HttpResponse.json(next);
      },
    ),
  );
  return { puts };
}

beforeEach(async () => {
  fakeServer();
  await fetchSubsystemGraphics('power', [third, fourth]);
  await fetchSubsystemGraphics('hvac', [third]);
});

test('標記文字預設不顯示', () => {
  expect(loadGraphicLayout('power', third).showLabels).toBe(false);
});

test('標記文字套用到同子系統的所有頁面，不影響其他子系統', async () => {
  await saveGraphicLayout('power', third, {
    ...loadGraphicLayout('power', third),
    showLabels: true,
  });
  expect(loadGraphicLayout('power', fourth).showLabels).toBe(true);
  expect(loadGraphicLayout('hvac', third).showLabels).toBe(false);
});

test('關閉標記文字後儲存，重新讀取仍為關閉', async () => {
  const layout = loadGraphicLayout('power', third);
  await saveGraphicLayout('power', third, { ...layout, showLabels: true });
  await saveGraphicLayout('power', third, { ...layout, showLabels: false });
  await fetchSubsystemGraphics('power', [third]);
  expect(loadGraphicLayout('power', third).showLabels).toBe(false);
});

test('頁面改名後保留標記位置，重新讀取仍在伺服器', async () => {
  const positions = { 'ahu-01': { x: 10, y: 20 } };
  await saveGraphicLayout('power', third, {
    ...loadGraphicLayout('power', third),
    positions,
  });
  await fetchSubsystemGraphics('power', [third]);
  const renamed = { ...third, name: 'A棟 3F' };
  expect(loadGraphicLayout('power', renamed).positions).toEqual(positions);
});

test('儲存位置時帶著該頁既有的燈具，儲存燈具時帶著既有的位置', async () => {
  const light = { id: 'l1', kind: 'point', x: 1, y: 2 };
  await savePageLights('lighting', third.id, [light]);
  await saveGraphicLayout('lighting', third, {
    ...loadGraphicLayout('lighting', third),
    positions: { a: { x: 5, y: 6 } },
  });
  const saved = currentPageLayout('lighting', third.id);
  expect(saved.lights).toEqual([light]);
  expect(saved.positions).toEqual({ a: { x: 5, y: 6 } });
  expect(saved.version).toBe(2);
});

test('版本已被他人更新時儲存失敗，保留原快取', async () => {
  await saveGraphicLayout('power', third, {
    ...loadGraphicLayout('power', third),
    positions: { a: { x: 1, y: 1 } },
  });
  // 另一位工程人員在這之前已存過同一頁：本機版本落後
  fakeServer();
  await fetchSubsystemGraphics('power', [third]);
  await savePageLights('power', third.id, []);
  server.resetHandlers();
  server.use(
    http.put(
      at('/api/subsystem-graphics/power/pages/:page'),
      () => new HttpResponse(null, { status: 409 }),
    ),
  );
  await expect(
    saveGraphicLayout('power', third, {
      ...loadGraphicLayout('power', third),
      positions: { b: { x: 2, y: 2 } },
    }),
  ).rejects.toBeInstanceOf(ConflictError);
  expect(loadGraphicLayout('power', third).positions).toEqual({});
});

test('有點位總表頁時只讀取平面圖頁的版面', async () => {
  const requested: string[] = [];
  server.use(
    http.get(
      at('/api/subsystem-graphics/:subsystem/pages/:page'),
      ({ params }) => {
        requested.push(String(params.page));
        return HttpResponse.json({ version: 0, positions: [], lights: [] });
      },
    ),
  );
  const board = {
    id: 'board',
    name: '總表',
    plan: null,
    kind: 'board' as const,
  };
  await fetchSubsystemGraphics('power', [third, board]);
  expect(requested).toEqual([third.id]);
});

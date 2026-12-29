// @vitest-environment jsdom
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  expect,
  it,
  vi,
} from 'vitest';
import { reloadIfUpdated } from './app-update';

const page = (entry: string) =>
  `<!doctype html><script type="module" crossorigin src="${entry}"></script>`;
let published = '/assets/index-old.js';
const server = setupServer(
  http.get('*/index.html', () => HttpResponse.html(page(published))),
);
beforeAll(() => server.listen());
beforeEach(() => {
  sessionStorage.clear();
  published = '/assets/index-old.js';
  document.head.innerHTML =
    '<script type="module" src="/assets/index-old.js"></script>';
});
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

it('伺服器已換新版時重新載入', async () => {
  published = '/assets/index-new.js';
  const reload = vi.fn();

  expect(await reloadIfUpdated(reload)).toBe(true);
  expect(reload).toHaveBeenCalledTimes(1);
});

it('重新載入後仍是同一個舊版時不再重新載入，避免無限重整', async () => {
  published = '/assets/index-new.js';
  const reload = vi.fn();
  await reloadIfUpdated(reload);

  expect(await reloadIfUpdated(reload)).toBe(false);
  expect(reload).toHaveBeenCalledTimes(1);
});

it('版本沒有改變時不重新載入', async () => {
  const reload = vi.fn();

  expect(await reloadIfUpdated(reload)).toBe(false);
  expect(reload).not.toHaveBeenCalled();
});

it('連不上伺服器時保留畫面，不重新載入', async () => {
  server.use(http.get('*/index.html', () => HttpResponse.error()));
  const reload = vi.fn();

  expect(await reloadIfUpdated(reload)).toBe(false);
  expect(reload).not.toHaveBeenCalled();
});

it('伺服器回錯誤頁時不當成新版', async () => {
  server.use(
    http.get('*/index.html', () => new HttpResponse('維護中', { status: 503 })),
  );
  const reload = vi.fn();

  expect(await reloadIfUpdated(reload)).toBe(false);
  expect(reload).not.toHaveBeenCalled();
});

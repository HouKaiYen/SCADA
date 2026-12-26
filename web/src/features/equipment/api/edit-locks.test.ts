// @vitest-environment jsdom
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { clientId } from '@/shared/api';
import { watchClaim, type ClaimState } from '@/shared/edit-lock';
import {
  claimEditLock,
  loadEditLocks,
  releaseEditLock,
  takeOverEditLock,
} from './edit-locks-source';

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const lock = (user: string, client = 'c1') => ({
  equipmentId: 'e1',
  user,
  client,
  expiresAt: '2026-12-18T10:05:00Z',
});
const lockedBy = (user: string) =>
  HttpResponse.json(
    {
      code: 'lockedByOther',
      detail: `「${user}」正在編輯此設備`,
      users: lock(user),
    },
    { status: 409, headers: { 'Content-Type': 'application/problem+json' } },
  );

describe('設備編輯登記的來源', () => {
  it('讀取全部登記，並標出哪些是自己這個分頁持有的', async () => {
    server.use(
      http.get('*/api/equipment/locks', () =>
        HttpResponse.json([lock('wang'), lock('me', clientId)]),
      ),
    );
    expect(await loadEditLocks()).toEqual([
      { equipmentId: 'e1', user: 'wang', mine: false },
      { equipmentId: 'e1', user: 'me', mine: true },
    ]);
  });

  it('取得登記成功回傳 held；被他人持有（409）回傳持有者', async () => {
    server.use(
      http.put('*/api/equipment/e1/lock', () => HttpResponse.json(lock('me'))),
    );
    expect(await claimEditLock('e1')).toEqual({ held: true });
    server.use(http.put('*/api/equipment/e1/lock', () => lockedBy('wang')));
    expect(await claimEditLock('e1')).toEqual({ held: false, holder: 'wang' });
  });

  it('其他錯誤照常丟出；釋放與接手各送對應的請求', async () => {
    const calls: string[] = [];
    server.use(
      http.delete('*/api/equipment/e1/lock', ({ request }) => {
        // 重新整理或關閉分頁時也要送達
        calls.push(request.keepalive ? 'release' : 'dropped');
        return new HttpResponse(null, { status: 204 });
      }),
      http.put('*/api/equipment/e1/lock', async ({ request }) => {
        const body = (await request.json().catch(() => null)) as {
          takeover?: boolean;
        } | null;
        if (body?.takeover !== true)
          return new HttpResponse(null, { status: 500 });
        calls.push('takeover');
        return HttpResponse.json(lock('admin'));
      }),
    );
    await expect(claimEditLock('e1')).rejects.toThrow();
    await releaseEditLock('e1');
    await takeOverEditLock('e1');
    expect(calls).toEqual(['release', 'takeover']);
  });
});

const watchEditClaim = (id: string, onState: (state: ClaimState) => void) =>
  watchClaim(
    { claim: () => claimEditLock(id), release: () => releaseEditLock(id) },
    onState,
  );

describe('設備編輯登記的續期與釋放', () => {
  const minute = 60_000;
  let holder: string | undefined;
  let calls: string[];
  let states: ClaimState[];

  const flush = () => vi.advanceTimersByTimeAsync(0);

  beforeEach(() => {
    vi.useFakeTimers();
    holder = undefined;
    calls = [];
    states = [];
    server.use(
      http.put('*/api/equipment/e1/lock', () => {
        calls.push('claim');
        return holder ? lockedBy(holder) : HttpResponse.json(lock('me'));
      }),
      http.delete('*/api/equipment/e1/lock', () => {
        calls.push('release');
        return new HttpResponse(null, { status: 204 });
      }),
    );
  });
  afterEach(() => vi.useRealTimers());

  const start = () => watchEditClaim('e1', (state) => states.push(state)).stop;

  it('開始時取得登記；每分鐘在使用者仍有操作時續期', async () => {
    const stop = start();
    await flush();
    expect(states.at(-1)).toEqual({ status: 'held' });

    for (let index = 0; index < 4; index++) {
      window.dispatchEvent(new Event('keydown'));
      await vi.advanceTimersByTimeAsync(minute);
    }
    expect(calls.filter((call) => call === 'claim')).toHaveLength(5);
    stop();
  });

  it('超過 5 分鐘沒有操作就釋放並停止續期，回來操作時再取得', async () => {
    const stop = start();
    await flush();
    await vi.advanceTimersByTimeAsync(6 * minute);
    expect(calls).toContain('release');
    expect(states.at(-1)).toEqual({ status: 'idle' });
    const claims = calls.filter((call) => call === 'claim').length;
    await vi.advanceTimersByTimeAsync(3 * minute);
    expect(calls.filter((call) => call === 'claim')).toHaveLength(claims);

    window.dispatchEvent(new Event('pointerdown'));
    await flush();
    expect(states.at(-1)).toEqual({ status: 'held' });
    stop();
  });

  it('被他人持有時顯示持有者，並每 10 秒再試；對方釋放後取得', async () => {
    holder = 'wang';
    const stop = start();
    await flush();
    expect(states.at(-1)).toEqual({ status: 'blocked', holder: 'wang' });

    holder = undefined;
    await vi.advanceTimersByTimeAsync(10_000);
    expect(states.at(-1)).toEqual({ status: 'held' });
    stop();
  });

  it('立即重新確認：對方已釋放時馬上取得，不必等 10 秒', async () => {
    holder = 'wang';
    const watcher = watchEditClaim('e1', (state) => states.push(state));
    await flush();
    holder = undefined;
    watcher.recheck();
    await flush();
    expect(states.at(-1)).toEqual({ status: 'held' });
    watcher.stop();
  });

  it('停止時釋放自己持有的登記，之後不再送出請求', async () => {
    const stop = start();
    await flush();
    stop();
    await flush();
    expect(calls.at(-1)).toBe('release');
    const count = calls.length;
    await vi.advanceTimersByTimeAsync(10 * minute);
    expect(calls).toHaveLength(count);
  });

  it('關閉分頁（pagehide）時釋放登記', async () => {
    start();
    await flush();
    window.dispatchEvent(new Event('pagehide'));
    await flush();
    expect(calls.at(-1)).toBe('release');
  });

  it('沒取得登記就停止時不送出釋放', async () => {
    holder = 'wang';
    const stop = start();
    await flush();
    stop();
    await flush();
    expect(calls).not.toContain('release');
  });
});

// @vitest-environment jsdom
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { clientId } from '@/shared/api';
import {
  graphicLock,
  graphicLockKey,
  loadGraphicLocks,
  takeOverGraphicLock,
} from './graphic-locks';

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const path = '*/api/subsystem-graphics/hvac/pages/p1/lock';
const lock = (user: string, client = 'c1', pageId = 'p1') => ({
  subsystemId: 'hvac',
  pageId,
  user,
  client,
});

describe('圖控頁面編輯登記的來源', () => {
  it('以子系統加頁面取得與釋放；被他人持有回傳持有者', async () => {
    const calls: string[] = [];
    server.use(
      http.put(path, () => HttpResponse.json(lock('me'))),
      http.delete(path, ({ request }) => {
        // 重新整理或關閉分頁時也要送達
        calls.push(request.keepalive ? 'release' : 'dropped');
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const target = graphicLock(graphicLockKey('hvac', 'p1'));
    expect(await target.claim()).toEqual({ held: true });
    await target.release();
    expect(calls).toEqual(['release']);
    server.use(
      http.put(path, () =>
        HttpResponse.json(
          { code: 'lockedByOther', users: lock('wang') },
          { status: 409 },
        ),
      ),
    );
    expect(await target.claim()).toEqual({ held: false, holder: 'wang' });
  });

  it('接手帶 takeover', async () => {
    let body: unknown;
    server.use(
      http.put(path, async ({ request }) => {
        body = await request.json();
        return HttpResponse.json(lock('admin'));
      }),
    );
    await takeOverGraphicLock('hvac', 'p1');
    expect(body).toEqual({ takeover: true });
  });

  it('只列出本子系統中他人持有的頁面', async () => {
    server.use(
      http.get('*/api/subsystem-graphics/locks', () =>
        HttpResponse.json([
          lock('wang'),
          lock('me', clientId, 'p2'),
          { ...lock('li', 'c3', 'p3'), subsystemId: 'power' },
        ]),
      ),
    );
    expect(await loadGraphicLocks('hvac')).toEqual({ p1: 'wang' });
  });
});

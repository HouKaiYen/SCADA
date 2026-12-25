// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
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
import { api, send } from '@/shared/api';
import { GraphicLockScope } from './GraphicLockScope';

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  cleanup();
  server.resetHandlers();
});
afterAll(() => server.close());

let holder: string | undefined;
const blocked = () =>
  HttpResponse.json(
    { code: 'lockedByOther', users: { user: holder } },
    { status: 409 },
  );

function setup({ dirty = false, canTakeOver = false } = {}) {
  server.use(
    http.put(
      '*/api/subsystem-graphics/hvac/pages/p1/lock',
      async ({ request }) => {
        const body = (await request.json().catch(() => null)) as {
          takeover?: boolean;
        } | null;
        if (body?.takeover) holder = undefined;
        return holder ? blocked() : HttpResponse.json({});
      },
    ),
    http.delete(
      '*/api/subsystem-graphics/hvac/pages/p1/lock',
      () => new HttpResponse(null, { status: 204 }),
    ),
  );
  const onRefresh = vi.fn();
  render(
    <GraphicLockScope
      subsystemId="hvac"
      pageId="p1"
      ownName="li"
      canTakeOver={canTakeOver}
      dirty={dirty}
      onRefresh={onRefresh}
    >
      <p>版面編輯</p>
    </GraphicLockScope>,
  );
  const readOnly = () =>
    screen.getByText('版面編輯').parentElement!.hasAttribute('inert');
  return { onRefresh, readOnly };
}

describe('GraphicLockScope', () => {
  it('無人編輯時可以編輯，不顯示提示', async () => {
    holder = undefined;
    const { readOnly } = setup();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(readOnly()).toBe(false);
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('他人編輯中：唯讀並顯示編輯者；非工程人員沒有接手', async () => {
    holder = '王先生';
    const { readOnly } = setup();
    expect((await screen.findByRole('status')).textContent).toContain(
      '「王先生」編輯中',
    );
    expect(readOnly()).toBe(true);
    expect(screen.queryByRole('button', { name: '接手編輯' })).toBeNull();
  });

  it('接手後可以編輯並重新讀取最新內容', async () => {
    holder = '王先生';
    const { readOnly, onRefresh } = setup({ canTakeOver: true });
    fireEvent.click(await screen.findByRole('button', { name: '接手編輯' }));
    await waitFor(() => expect(readOnly()).toBe(false));
    expect(onRefresh).toHaveBeenCalledOnce();
  });

  it('寫入被擋下時立即唯讀，保留畫面上的修改並提供重新讀取', async () => {
    holder = undefined;
    const { readOnly, onRefresh } = setup({ dirty: true });
    await new Promise((resolve) => setTimeout(resolve, 20));
    holder = '王先生';
    server.use(
      http.put('*/api/subsystem-graphics/hvac/pages/p1', () => blocked()),
    );
    await send(
      api.PUT('/api/subsystem-graphics/{subsystemId}/pages/{pageId}', {
        params: { path: { subsystemId: 'hvac', pageId: 'p1' } },
        body: {} as never,
      }),
    ).catch(() => undefined);
    const notice = await screen.findByRole('status');
    expect(notice.textContent).toContain('王先生');
    expect(notice.textContent).toContain('不會自動送出');
    expect(readOnly()).toBe(true);
    expect(onRefresh).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: '重新讀取' }));
    expect(onRefresh).toHaveBeenCalledOnce();
  });

  it('有未儲存的修改時，接手後不重新讀取', async () => {
    holder = '王先生';
    const { readOnly, onRefresh } = setup({ dirty: true, canTakeOver: true });
    fireEvent.click(await screen.findByRole('button', { name: '接手編輯' }));
    await waitFor(() => expect(readOnly()).toBe(false));
    expect(onRefresh).not.toHaveBeenCalled();
  });
});

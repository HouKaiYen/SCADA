// @vitest-environment jsdom
import { QueryClientProvider } from '@tanstack/react-query';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { useState } from 'react';
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { createApiClient, createQueryClient, send } from '@/shared/api';
import type { Session } from '../model/session';
import { SessionExpiry } from './SessionExpiry';

const server = setupServer();
beforeAll(() => {
  server.listen({ onUnhandledRequest: 'error' });
  // jsdom 沒有實作對話框的開啟
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
    this.dispatchEvent(new Event('close'));
  };
});
afterEach(() => {
  server.resetHandlers();
  cleanup();
  vi.useRealTimers();
});
afterAll(() => server.close());

const at = (path: string) => new URL(path, window.location.href).href;

const session = (extra: Partial<Session> = {}) =>
  ({
    username: 'operator',
    viewOnly: false,
    expiresInSeconds: 3600,
    ...extra,
  }) as Session;

function Harness({
  value,
  onRefresh = () => {},
  onSignedIn = () => {},
}: {
  value: Session;
  onRefresh?: () => void;
  onSignedIn?: (username: string) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <QueryClientProvider client={createQueryClient()}>
      <SessionExpiry
        session={value}
        open={open}
        onOpenChange={setOpen}
        onRefresh={onRefresh}
        onSignedIn={onSignedIn}
      />
    </QueryClientProvider>
  );
}

const command = () =>
  send(
    createApiClient().POST('/api/points/{pointId}/commands', {
      params: { path: { pointId: 'p1' } },
      body: {} as never,
    }),
  ).catch(() => {});

describe('登入到期', () => {
  it('有效期間不顯示任何提示', () => {
    render(<Harness value={session()} />);

    expect(screen.queryByText('登入已到期，僅供查看')).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('時間到時重新讀取身分，不需任何操作', () => {
    vi.useFakeTimers();
    const refresh = vi.fn();
    render(
      <Harness value={session({ expiresInSeconds: 60 })} onRefresh={refresh} />,
    );

    act(() => vi.advanceTimersByTime(59_000));
    expect(refresh).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(2_000));
    expect(refresh).toHaveBeenCalledOnce();
  });

  it('僅供查看時標示，按下重新登入可取消並繼續查看', () => {
    render(
      <Harness value={session({ viewOnly: true, expiresInSeconds: 0 })} />,
    );

    expect(screen.getByRole('status').textContent).toContain(
      '登入已到期，僅供查看',
    );
    fireEvent.click(screen.getByRole('button', { name: '重新登入' }));
    expect(screen.getByRole('dialog')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '繼續查看' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('重新登入可按 Esc 略過並繼續查看，點背景不關閉', () => {
    render(
      <Harness value={session({ viewOnly: true, expiresInSeconds: 0 })} />,
    );
    fireEvent.click(screen.getByRole('button', { name: '重新登入' }));
    const dialog = screen.getByRole<HTMLDialogElement>('dialog', {
      name: '重新登入',
    });

    fireEvent.click(dialog);
    expect(dialog.open).toBe(true);
    // 瀏覽器按 Esc 時送出 cancel，沒有被阻擋才關閉
    if (fireEvent(dialog, new Event('cancel', { cancelable: true })))
      dialog.close();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('到期後操作先要求重新登入，登入後不重送操作', async () => {
    let commands = 0;
    server.use(
      http.post(at('/api/points/p1/commands'), () => {
        commands += 1;
        return HttpResponse.json({ code: 'sessionExpired' }, { status: 401 });
      }),
      http.post(
        at('/api/sessions'),
        () => new HttpResponse(null, { status: 204 }),
      ),
    );
    const signedIn = vi.fn();
    const refresh = vi.fn();
    render(
      <Harness value={session()} onRefresh={refresh} onSignedIn={signedIn} />,
    );

    fireEvent.pointerDown(window);
    await act(command);
    expect(refresh).toHaveBeenCalled();
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect((screen.getByLabelText('帳號') as HTMLInputElement).value).toBe(
      'operator',
    );
    fireEvent.change(screen.getByLabelText('密碼'), {
      target: { value: 'secret' },
    });
    fireEvent.click(screen.getByRole('button', { name: '登入' }));
    await vi.waitFor(() => expect(signedIn).toHaveBeenCalledWith('operator'));

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(commands).toBe(1);
  });

  it('沒有使用者操作的背景寫入不彈出登入框', async () => {
    server.use(
      http.post(at('/api/points/p1/commands'), () =>
        HttpResponse.json({ code: 'sessionExpired' }, { status: 401 }),
      ),
    );
    render(<Harness value={session()} />);

    await act(command);

    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

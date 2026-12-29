// @vitest-environment jsdom
import { QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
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
import { sessionQuery } from '@/features/auth';
import { createQueryClient, onSessionExpired } from '@/shared/api';
import { answerConfirm } from '@/shared/test';
import { RunStatusNotice } from './RunStatusNotice';

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  server.resetHandlers();
  cleanup();
});
afterAll(() => server.close());

const open = (status: object) => {
  server.use(
    http.get(new URL('/api/run-status', window.location.href).href, () =>
      HttpResponse.json({
        running: true,
        trialSeconds: null,
        graceSeconds: null,
        expiresOn: null,
        ...status,
      }),
    ),
  );
  render(
    <QueryClientProvider client={createQueryClient()}>
      <RunStatusNotice />
    </QueryClientProvider>,
  );
};

it('試用中以一般提示顯示剩餘時間', async () => {
  open({ trialSeconds: 7200 });
  expect((await screen.findByRole('status')).textContent).toBe(
    '試用中，剩餘 2 小時 0 分',
  );
});

it('隨身碟移除時以警示顯示', async () => {
  open({ graceSeconds: 3600 });
  expect((await screen.findByRole('alert')).textContent).toContain(
    '授權隨身碟已移除',
  );
});

const at = (path: string) => new URL(path, window.location.href).href;

/** 試用結束後的伺服器：再次啟用成功（或他人已啟用而回 409）之後回報執行中。 */
function ended({ answer = 201, viewOnly = false } = {}) {
  let running = false;
  const posts = vi.fn();
  server.use(
    http.get(at('/api/run-status'), () =>
      HttpResponse.json({
        running,
        trialSeconds: running ? 7200 : 0,
        graceSeconds: null,
        expiresOn: null,
      }),
    ),
    http.post(at('/api/trials'), () => {
      posts();
      running = answer === 201 || answer === 409;
      return HttpResponse.json({ title: '伺服器的說明' }, { status: answer });
    }),
  );
  const client = createQueryClient();
  client.setQueryData(sessionQuery.queryKey, { viewOnly } as never);
  render(
    <QueryClientProvider client={client}>
      <RunStatusNotice />
    </QueryClientProvider>,
  );
  return posts;
}

const renewButton = () => screen.findByRole('button', { name: '再次啟用試用' });
const runningAgain = () => screen.findByText('試用中，剩餘 2 小時 0 分');

describe('再次啟用試用', () => {
  it('試用結束時提示旁有按鈕，且不要求重新啟動軟體', async () => {
    ended();
    expect(await renewButton()).toBeTruthy();
    expect(screen.getByRole('alert').textContent).not.toContain('重新啟動');
  });

  it('試用進行中沒有按鈕', async () => {
    open({ trialSeconds: 60 });
    await screen.findByRole('alert');
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('確認後啟用並顯示試用中', async () => {
    const posts = ended();
    fireEvent.click(await renewButton());
    expect(await answerConfirm(true)).toBe(
      '採集、警報與控制會立即恢復，排程與連動可能馬上控制現場設備。',
    );
    expect(await runningAgain()).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
    expect(posts).toHaveBeenCalledTimes(1);
  });

  it('取消時維持停止', async () => {
    const posts = ended();
    fireEvent.click(await renewButton());
    await answerConfirm(false);
    expect(posts).not.toHaveBeenCalled();
    expect(await renewButton()).toBeTruthy();
  });

  it('連按兩下只送出一次', async () => {
    const posts = ended();
    const button = await renewButton();
    fireEvent.click(button);
    fireEvent.click(button);
    expect(await screen.findAllByRole('alertdialog')).toHaveLength(1);
    await answerConfirm(true);
    await runningAgain();
    expect(posts).toHaveBeenCalledTimes(1);
  });

  it('他人同時啟用時不顯示錯誤，畫面更新為試用中', async () => {
    ended({ answer: 409 });
    fireEvent.click(await renewButton());
    await answerConfirm(true);
    expect(await runningAgain()).toBeTruthy();
    expect(screen.queryByText('無法再次啟用試用')).toBeNull();
  });

  it('其他失敗時說明原因，監控維持停止', async () => {
    ended({ answer: 500 });
    fireEvent.click(await renewButton());
    await answerConfirm(true);
    expect(await screen.findByText('無法再次啟用試用')).toBeTruthy();
    expect(await renewButton()).toBeTruthy();
  });

  it('登入已到期時先要求重新登入，不送出啟用', async () => {
    const expired = vi.fn();
    const stop = onSessionExpired(expired);
    const posts = ended({ viewOnly: true });
    fireEvent.click(await renewButton());
    expect(expired).toHaveBeenCalledWith(true);
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(posts).not.toHaveBeenCalled();
    stop();
  });
});

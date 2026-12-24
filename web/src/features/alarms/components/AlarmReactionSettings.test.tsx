// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { defaultReactions } from '../api/alarm-store';
import { AlarmReactionSettings } from './AlarmReactionSettings';

type Row = { level: string; popup: boolean; sound: string; jump: boolean };
const rows = (): Row[] =>
  Object.entries(defaultReactions).map(([level, reaction]) => ({
    level,
    ...reaction,
  }));

let server: { revision: number; reactions: Row[] };
/** 下一次儲存回應的狀態碼 */
let saveStatus: number;
const saved: unknown[] = [];

beforeEach(() => {
  server = { revision: 1, reactions: rows() };
  saveStatus = 200;
  saved.length = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (request: Request) => {
      if (request.method === 'GET') return Response.json(server);
      const body = (await request.json()) as typeof server;
      saved.push(body);
      if (saveStatus !== 200)
        return Response.json(
          { code: 'revisionConflict' },
          { status: saveStatus },
        );
      server = { revision: body.revision + 1, reactions: body.reactions };
      return Response.json(server);
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function view() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <AlarmReactionSettings onTry={() => {}} />
    </QueryClientProvider>,
  );
  const box = (name: string) => screen.getByLabelText<HTMLInputElement>(name);
  await waitFor(() => expect(box('一般警報閃爍與通知').disabled).toBe(false));
  return box;
}

it('顯示伺服器的設定，勾選即以讀到的版本儲存', async () => {
  server.reactions[1].popup = false;
  const box = await view();
  expect(box('一般警報閃爍與通知').checked).toBe(false);

  fireEvent.click(box('一般警報閃爍與通知'));

  expect(await screen.findByText('已儲存發生時的反應。')).toBeTruthy();
  expect(box('一般警報閃爍與通知').checked).toBe(true);
  expect(saved).toEqual([{ revision: 1, reactions: rows() }]);
});

it('版本已被他人更新：換成最新內容並提示', async () => {
  const box = await view();
  server = { revision: 2, reactions: rows() };
  server.reactions[2].popup = true;
  saveStatus = 409;

  fireEvent.click(box('一般警報閃爍與通知'));

  expect(
    await screen.findByText('設定已被他人修改，已換成最新內容。'),
  ).toBeTruthy();
  await waitFor(() => expect(box('提示警報閃爍與通知').checked).toBe(true));
  expect(box('一般警報閃爍與通知').checked).toBe(true);
});

it('儲存失敗時還原並提示', async () => {
  const box = await view();
  saveStatus = 500;

  fireEvent.click(box('一般警報閃爍與通知'));

  expect((await screen.findByRole('alert')).textContent).toContain('儲存失敗');
  await waitFor(() => expect(box('一般警報閃爍與通知').checked).toBe(true));
});

it('讀不到目前設定時不可修改', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.resolve(new Response(null, { status: 500 }))),
  );
  render(
    <QueryClientProvider client={new QueryClient()}>
      <AlarmReactionSettings onTry={() => {}} />
    </QueryClientProvider>,
  );
  expect(
    (await screen.findByRole('alert', {}, { timeout: 10_000 })).textContent,
  ).toContain('讀不到目前的設定');
  expect(
    screen.getByLabelText<HTMLInputElement>('一般警報閃爍與通知').disabled,
  ).toBe(true);
});

it('重大警報不通知且無聲時仍儲存，並顯示警告', async () => {
  const box = await view();
  const warning = () =>
    screen.queryByText(/所有監控電腦都不會主動提醒重大警報/);
  expect(warning()).toBeNull();

  fireEvent.click(box('重大警報閃爍與通知'));
  await screen.findByText('已儲存發生時的反應。');
  expect(warning()).toBeNull();
  await waitFor(() => expect(box('重大警報閃爍與通知').disabled).toBe(false));
  fireEvent.change(screen.getByLabelText('重大警報聲音'), {
    target: { value: 'none' },
  });

  await waitFor(() => expect(saved).toHaveLength(2));
  expect(warning()).toBeTruthy();
});

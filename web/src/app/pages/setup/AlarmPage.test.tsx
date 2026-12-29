// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { MemoryRouter } from 'react-router';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import { AlarmPage } from './AlarmPage';

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: 'bypass' }));
afterEach(() => {
  cleanup();
  server.resetHandlers();
  localStorage.clear();
});
afterAll(() => server.close());

const group = (id: string, name: string, members: unknown[]) => ({
  id,
  name,
  level: '重大',
  pageId: null,
  category: '火警',
  icon: null,
  members,
});

/** 伺服器上的群組；回傳收到的儲存內容。 */
function groups(
  revision: number,
  list: unknown[],
  save?: (body: { revision: number; groups: unknown[] }) => Response,
) {
  const state = { revision, groups: list };
  const sent: { revision: number; groups: unknown[] }[] = [];
  server.use(
    http.get('*/api/alarm-groups', () => HttpResponse.json(state)),
    http.put('*/api/alarm-groups', async ({ request }) => {
      const body = (await request.json()) as (typeof sent)[number];
      sent.push(body);
      if (save) return save(body);
      Object.assign(state, {
        revision: state.revision + 1,
        groups: body.groups,
      });
      return HttpResponse.json(state);
    }),
  );
  return { sent, state };
}

function show() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <AlarmPage pointHref={() => '/'} onOpenPoint={() => {}} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const rename = (from: string, to: string) => {
  const field = screen.getByLabelText(`${from} 名稱`);
  fireEvent.change(field, { target: { value: to } });
  fireEvent.blur(field);
};

it('顯示伺服器上的群組，不用瀏覽器裡的舊群組，沒有成員時標示', async () => {
  localStorage.setItem(
    'scada-preview-alarm-groups',
    JSON.stringify([{ id: 'old', name: '舊群組', level: '一般', members: [] }]),
  );
  groups(3, [group('g', '4F 火警', [])]);
  show();
  await screen.findByLabelText('4F 火警 名稱');
  expect(screen.queryByLabelText('舊群組 名稱')).toBeNull();
  expect(screen.getByText('沒有可用的點位，不會警報')).toBeTruthy();
});

it('修改時帶修訂號儲存，連續修改依序使用新的修訂號', async () => {
  const { sent } = groups(3, [
    group('g', '4F 火警', [{ pointId: 'smoke', code: null }]),
  ]);
  show();
  await screen.findByLabelText('4F 火警 名稱');
  rename('4F 火警', '四樓火警');
  fireEvent.change(screen.getByLabelText('四樓火警 等級'), {
    target: { value: '一般' },
  });
  await waitFor(() => expect(sent).toHaveLength(2));
  expect(sent.map(({ revision }) => revision)).toEqual([3, 4]);
  expect(sent[1].groups).toEqual([
    {
      ...group('g', '四樓火警', [{ pointId: 'smoke', code: null }]),
      level: '一般',
    },
  ]);
  await screen.findByText('已儲存警報群組。');
});

it('他人已先儲存時不覆蓋，重新讀取並說明', async () => {
  const stored = groups(3, [group('g', '4F 火警', [])], () => {
    stored.state.revision = 4;
    stored.state.groups = [
      group('g', '4F 火警', []),
      group('h', '甲新增的群組', []),
    ];
    return new HttpResponse(null, { status: 409 });
  });
  show();
  await screen.findByLabelText('4F 火警 名稱');
  rename('4F 火警', '乙的修改');
  await screen.findByText('警報群組已被其他人更新，已重新讀取，請再改一次。');
  await screen.findByLabelText('甲新增的群組 名稱');
  expect(screen.getByLabelText('4F 火警 名稱')).toBeTruthy();
  expect(screen.queryByLabelText('乙的修改 名稱')).toBeNull();
});

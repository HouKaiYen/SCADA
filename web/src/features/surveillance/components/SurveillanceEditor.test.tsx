// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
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
import { SurveillanceEditor } from './SurveillanceEditor';

vi.mock('./CameraPlan', () => ({ CameraPlan: () => null }));
vi.mock('@/features/graphics', async (original) => ({
  ...(await original<object>()),
  loadMarkerSize: () => 40,
  saveMarkerSize: () => Promise.resolve(),
}));

const camera = {
  id: 'c1',
  revision: 3,
  pageId: 'p1',
  number: 1,
  name: '大廳',
  x: 10,
  y: 20,
  bearing: 0,
  fieldOfView: 70,
  configured: true,
  online: true,
  source: {
    url: 'rtsp://192.168.1.10/a',
    username: 'admin',
    hasPassword: true,
  },
};
const sent: { path: string; body: Record<string, unknown> }[] = [];
const server = setupServer(
  http.get('*/api/cameras', () => HttpResponse.json([camera])),
  http.put('*/api/cameras/:id', async ({ request, params }) => {
    const body = (await request.json()) as Record<string, unknown>;
    sent.push({ path: String(params.id), body });
    return HttpResponse.json({
      ...camera,
      ...body,
      source: camera.source,
      revision: 4,
    });
  }),
);
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => vi.spyOn(window, 'confirm').mockReturnValue(true));
afterEach(() => {
  cleanup();
  sent.length = 0;
  server.resetHandlers();
  vi.restoreAllMocks();
});
afterAll(() => server.close());

async function open() {
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <SurveillanceEditor
        floor={{ id: 'p1', name: '1F' }}
        image={{ src: '', width: 100, height: 100 } as never}
        dirty
        onDirtyChange={vi.fn()}
      />
    </QueryClientProvider>,
  );
  await screen.findByLabelText('連結');
}
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const save = () =>
  fireEvent.click(screen.getByRole('button', { name: '儲存圖控' }));

it('沒有重新輸入密碼時沿用，清除時送出空白', async () => {
  await open();
  type('名稱', '大門');
  save();
  await screen.findByText('已儲存。');
  expect(sent[0]).toMatchObject({
    path: 'c1',
    body: {
      revision: 3,
      name: '大門',
      source: { username: 'admin', password: null },
    },
  });
  fireEvent.click(screen.getByRole('button', { name: '清除密碼' }));
  save();
  await vi.waitFor(() => expect(sent).toHaveLength(2));
  expect(sent[1].body).toMatchObject({ revision: 4, source: { password: '' } });
});

it('錯誤的連結不送出並指出是哪一台', async () => {
  await open();
  type('連結', 'rtsp://192.168.1.999/a');
  save();
  await screen.findByText(/請修正影像連結：大廳/);
  expect(sent).toEqual([]);
});

it('被別人改過時換成最新內容並說明', async () => {
  await open();
  type('名稱', '我改的');
  server.use(
    http.put('*/api/cameras/:id', () =>
      HttpResponse.json({ code: 'conflict' }, { status: 409 }),
    ),
    http.get('*/api/cameras', () =>
      HttpResponse.json([{ ...camera, revision: 9, name: '別人改的' }]),
    ),
  );
  save();
  await screen.findByText(/已被其他人修改/);
  expect(screen.getByLabelText<HTMLInputElement>('名稱').value).toBe(
    '別人改的',
  );
});

it('他人持有頁面編輯登記時保留修改並顯示編輯者', async () => {
  await open();
  type('名稱', '我改的');
  server.use(
    http.put('*/api/cameras/:id', () =>
      HttpResponse.json(
        { code: 'lockedByOther', detail: '「wang」正在編輯此圖控頁面' },
        { status: 409 },
      ),
    ),
  );
  save();
  await screen.findByText(/「wang」正在編輯/);
  expect(screen.getByLabelText<HTMLInputElement>('名稱').value).toBe('我改的');
});

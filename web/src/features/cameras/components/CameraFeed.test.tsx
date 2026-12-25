// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';
import { newCamera } from '../model/cameras';
import { CameraFeed } from './CameraFeed';
import { SourcePreview } from './SourcePreview';

/** 假的播放器：記錄載入的位址，並可觸發嚴重錯誤。 */
const player = vi.hoisted(() => ({
  loaded: [] as string[],
  destroyed: 0,
  fail: () => {},
}));
vi.mock('hls.js', () => ({
  default: class {
    static isSupported = () => true;
    static Events = { ERROR: 'error' };
    on(_name: string, handler: (event: string, data: object) => void) {
      player.fail = () => handler('error', { fatal: true });
    }
    loadSource = (src: string) => player.loaded.push(src);
    attachMedia = () => {};
    destroy = () => player.destroyed++;
  },
}));

const calls: string[] = [];
const server = setupServer(
  http.post('*/api/camera-previews', async ({ request }) => {
    calls.push(JSON.stringify(await request.json()));
    return HttpResponse.json({ id: 'v1', playlistPath: '/preview/v1' });
  }),
  http.delete('*/api/camera-previews/:id', ({ params }) => {
    calls.push(`close ${String(params.id)}`);
    return new HttpResponse(null, { status: 204 });
  }),
);
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  server.resetHandlers();
  calls.length = 0;
  player.loaded.length = 0;
  player.destroyed = 0;
});
afterAll(() => server.close());

const camera = {
  ...newCamera('c1', []),
  name: '大廳',
  configured: true,
  url: 'rtsp://192.168.1.10/a',
};
const loaded = (count: number) =>
  vi.waitFor(() => expect(player.loaded).toHaveLength(count));

it('播放 SCADA 的位址；中斷時說明並自動重新連線', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  const view = render(<CameraFeed camera={camera} />);
  expect(screen.getByText('影像載入中…')).toBeTruthy();
  await loaded(1);
  expect(player.loaded).toEqual(['/api/cameras/c1/index.m3u8']);
  fireEvent.playing(screen.getByLabelText('CAM-01 大廳'));
  expect(screen.queryByText('影像載入中…')).toBeNull();

  act(() => player.fail());
  expect(screen.getByText(/影像中斷/)).toBeTruthy();
  await act(() => vi.advanceTimersByTimeAsync(10_000));
  await loaded(2);
  fireEvent.playing(screen.getByLabelText('CAM-01 大廳'));
  expect(screen.queryByText(/影像中斷/)).toBeNull();

  view.unmount();
  expect(player.destroyed).toBe(2);
});

it('未設定來源時不連線', () => {
  render(<CameraFeed camera={{ ...camera, configured: false }} />);
  expect(screen.getByText('尚未設定影像來源')).toBeTruthy();
  expect(player.loaded).toEqual([]);
});

it('儲存前預覽目前輸入的來源，改了來源或離開就關閉', async () => {
  const view = render(<SourcePreview camera={camera} disabled={false} />);
  fireEvent.click(screen.getByRole('button', { name: '預覽影像' }));
  await loaded(1);
  expect(player.loaded).toEqual(['/preview/v1']);
  expect(JSON.parse(calls[0])).toEqual({
    source: { url: camera.url, username: '', password: null },
    cameraId: 'c1',
  });
  view.rerender(
    <SourcePreview
      camera={{ ...camera, url: 'rtsp://192.168.1.10/b' }}
      disabled={false}
    />,
  );
  expect(screen.getByRole('button', { name: '預覽影像' })).toBeTruthy();
  view.unmount();
  await vi.waitFor(() => expect(calls).toContain('close v1'));
});

it('無法預覽時說明原因', async () => {
  server.use(
    http.post('*/api/camera-previews', () =>
      HttpResponse.json({ detail: '伺服器尚未啟用影像轉發' }, { status: 503 }),
    ),
  );
  render(<SourcePreview camera={camera} disabled={false} />);
  fireEvent.click(screen.getByRole('button', { name: '預覽影像' }));
  await screen.findByText(/伺服器尚未啟用影像轉發/);
});

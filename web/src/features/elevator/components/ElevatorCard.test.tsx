// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import {
  defaultNumber,
  emptyAlarm,
  type EquipmentData,
} from '@/features/equipment';
import { sessionQuery } from '@/features/auth';
import type { VideoSource } from '@/features/cameras';
import { ElevatorCard } from './ElevatorCard';

const loaded = vi.hoisted(() => [] as string[]);
vi.mock('hls.js', () => ({
  default: class {
    static isSupported = () => true;
    static Events = { ERROR: 'error' };
    on = () => {};
    loadSource = (src: string) => loaded.push(src);
    attachMedia = () => {};
    destroy = () => {};
  },
}));
afterEach(() => {
  cleanup();
  loaded.length = 0;
});

const elevator = {
  id: 'e2',
  name: '電梯 2',
  subsystemId: 'elevator',
  pageId: '',
};
const data: EquipmentData = {
  modules: [],
  addresses: [],
  equipment: [elevator],
  points: [
    {
      id: 'floor',
      addressId: 'a1',
      equipmentId: 'e2',
      pointName: '目前樓層',
      writable: false,
      decode: defaultNumber,
      offText: '',
      onText: '',
      unit: 'F',
      alarm: emptyAlarm,
    },
  ],
};
const camera = (configured: boolean): VideoSource => ({
  id: 'e2',
  code: '車廂',
  name: '電梯 2',
  revision: 1,
  configured,
  online: null,
  url: '',
  username: '',
  hasPassword: false,
});
const show = (source?: VideoSource) => {
  const client = new QueryClient();
  client.setQueryData(sessionQuery.queryKey, { username: 'op' } as never);
  render(
    <QueryClientProvider client={client}>
      <ElevatorCard
        equipment={elevator}
        data={data}
        camera={source}
        controlSummary={() => null}
        preview
      />
    </QueryClientProvider>,
  );
};
const enlarge = () =>
  screen.getByRole<HTMLButtonElement>('button', { name: '開啟大視窗' });

it('設備點位旁顯示該電梯的車廂影像，可開啟大視窗', async () => {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  show(camera(true));
  expect(screen.getByText('目前樓層')).toBeTruthy();
  await vi.waitFor(() =>
    expect(loaded).toEqual(['/api/cameras/e2/index.m3u8']),
  );
  fireEvent.click(enlarge());
  expect(screen.getByRole('dialog', { name: /電梯 2/ })).toBeTruthy();
});

it('未設定車廂監視器時標示未設定，設備卡片照常顯示', () => {
  show(camera(false));
  expect(screen.getByText('目前樓層')).toBeTruthy();
  expect(screen.getByText('尚未設定影像來源')).toBeTruthy();
  expect(enlarge().disabled).toBe(true);
  expect(loaded).toEqual([]);
});

it('沒有查看攝影機的權限時不顯示影像區', () => {
  show();
  expect(screen.getByText('目前樓層')).toBeTruthy();
  expect(screen.queryByText('尚未設定影像來源')).toBeNull();
});

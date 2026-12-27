// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { DeviceCard } from '@/shared/floor-plan';
import { applyReadings } from '../api/equipment-store';
import { previewPermission } from '../model/control-permission';
import { defaultNumber, emptyAlarm } from '../model/point-draft';
import { type EquipmentData, type Point } from '../model/equipment';
import { useEquipmentDevice } from './use-equipment-device';

const commands: [string, unknown][] = [];
const server = setupServer(
  http.post('*/api/points/:id/commands', async ({ params, request }) => {
    commands.push([String(params.id), await request.json()]);
    return HttpResponse.json({ outcome: 'written' });
  }),
);
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterAll(() => server.close());
afterEach(() => {
  cleanup();
  applyReadings({}, []);
  commands.length = 0;
});

const point = (id: string, overrides: Partial<Point>): Point => ({
  id,
  addressId: 'a1',
  equipmentId: 'e1',
  pointName: id,
  writable: true,
  decode: { kind: 'bit' },
  offText: '關',
  onText: '開',
  unit: '',
  alarm: emptyAlarm,
  ...overrides,
});
const modes = {
  kind: 'codeMap' as const,
  codes: [
    { code: '0', text: '停' },
    { code: '1', text: '弱' },
    { code: '2', text: '強' },
  ],
};
const data: EquipmentData = {
  modules: [],
  addresses: [],
  equipment: [{ id: 'e1', name: 'AHU-01', subsystemId: 'hvac', pageId: '' }],
  points: [
    point('設定值', { decode: { ...defaultNumber, decimals: 1 }, unit: '°C' }),
    point('模式', { decode: modes, feedbackPointId: '模式回授' }),
    point('模式回授', { decode: modes, writable: false }),
    point('脈衝', { pulse: true, onText: '復歸' }),
    point('啟停', { feedbackPointId: '運轉' }),
    point('運轉', { writable: false }),
    point('燈', {}),
  ],
};

function Card() {
  const device = useEquipmentDevice({
    data,
    equipment: data.equipment[0]!,
    permission: previewPermission,
    controlSummary: () => null,
  });
  return <DeviceCard device={device} />;
}

const show = () => {
  applyReadings(
    { 設定值: 25, 模式: 1, 模式回授: 2, 脈衝: 0, 啟停: 1, 運轉: 0, 燈: 0 },
    [],
  );
  return render(<Card />);
};
const feedbacks = (container: HTMLElement) =>
  [...container.querySelectorAll('.device-control__feedback')].map(
    (node) => node.textContent,
  );
describe('監控卡片的控制項', () => {
  it('實際值與指令不一致時標示不符，沒有回授點位時標示無實際值', () => {
    const { container } = show();
    expect(feedbacks(container)).toEqual([
      '無實際值',
      '實際值：強 不符',
      '只送出開',
      '實際值：0 不符',
      '無實際值',
    ]);
  });

  it('脈衝按鈕送出開並累計次數', async () => {
    const { container } = show();
    act(() => screen.getByRole('button', { name: /脈衝|復歸/ }).click());
    expect(feedbacks(container)).toContain('已送出 1 次');
    await waitFor(() => expect(commands).toEqual([['脈衝', { value: 1 }]]));
  });

  it('代碼下拉選單送出所選代碼', async () => {
    show();
    fireEvent.change(screen.getByRole('combobox'), { target: { value: '2' } });
    await waitFor(() => expect(commands).toEqual([['模式', { value: 2 }]]));
  });
});

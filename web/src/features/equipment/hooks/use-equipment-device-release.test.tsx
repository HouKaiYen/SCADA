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
import { DeviceCard } from '@/shared/floor-plan';
import { applyReadings, applyReleasable } from '../api/equipment-store';
import { emptyAlarm, type EquipmentData } from '../model/equipment';
import {
  previewPermission,
  type ControlPermission,
} from '../model/control-permission';
import { useEquipmentDevice } from './use-equipment-device';

const commands: unknown[] = [];
let status = 200;
const server = setupServer(
  http.post(
    new URL('/api/points/fan/commands', window.location.href).href,
    async ({ request }) => {
      commands.push(await request.json());
      return status === 200
        ? HttpResponse.json({ outcome: 'written' })
        : HttpResponse.json({ outcome: 'failed' }, { status });
    },
  ),
);
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterAll(() => server.close());
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  applyReadings({}, []);
  applyReleasable([]);
  commands.length = 0;
  status = 200;
});

const data = {
  modules: [],
  addresses: [{ id: 'a1', moduleId: 'm1', area: 'binaryOutput', offset: 1 }],
  equipment: [{ id: 'ahu', name: '空調箱', subsystemId: 'hvac', pageId: 'p' }],
  points: [
    {
      id: 'fan',
      addressId: 'a1',
      equipmentId: 'ahu',
      pointName: '送風機',
      writable: true,
      decode: { kind: 'bit' },
      offText: '停',
      onText: '開',
      unit: '',
      alarm: emptyAlarm,
    },
  ],
} as unknown as EquipmentData;

function Card({
  permission = previewPermission,
  monitoring = true,
}: {
  permission?: ControlPermission;
  monitoring?: boolean;
}) {
  const device = useEquipmentDevice({
    equipment: data.equipment[0]!,
    data,
    permission,
    controlSummary: () => null,
    armingControl: monitoring,
  });
  return <DeviceCard device={device} />;
}

const button = () => screen.queryByRole('button', { name: /交還設備自動控制/ });

describe('交還設備自動控制', () => {
  it('確認後送出交還，並說明交還前排程不會生效', async () => {
    applyReleasable(['fan']);
    applyReadings({ fan: 1 }, []);
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    render(<Card />);
    expect(screen.getByText(/設備自己的排程不會生效/)).toBeTruthy();
    fireEvent.click(button()!);
    expect(confirm).toHaveBeenCalledOnce();
    expect(commands).toEqual([]);
    confirm.mockReturnValue(true);
    fireEvent.click(button()!);
    await waitFor(() => expect(commands).toEqual([{ kind: 'release' }]));
  });

  it('設備沒有接受時顯示失敗', async () => {
    applyReleasable(['fan']);
    applyReadings({ fan: 1 }, []);
    status = 502;
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    render(<Card />);
    fireEvent.click(button()!);
    expect((await screen.findByRole('alert')).textContent).toContain(
      '送風機：設備沒有回應',
    );
  });

  it('不能交還或預覽時不顯示；沒有控制權時反灰', () => {
    applyReadings({ fan: 1 }, []);
    const { rerender } = render(<Card />);
    expect(button()).toBeNull();
    applyReleasable(['fan']);
    rerender(
      <Card permission={{ ...previewPermission, point: () => false }} />,
    );
    expect(button()?.matches(':disabled')).toBe(true);
    rerender(<Card monitoring={false} />);
    expect(button()).toBeNull();
  });
});

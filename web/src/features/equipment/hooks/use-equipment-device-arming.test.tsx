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
import { applyArming, applyReadings } from '../api/equipment-store';
import { emptyAlarm, type EquipmentData } from '../model/equipment';
import { previewPermission } from '../model/control-permission';
import { useEquipmentDevice } from './use-equipment-device';

const commands: unknown[] = [];
let status = 200;
const server = setupServer(
  http.post(
    new URL('/api/points/ir/commands', window.location.href).href,
    async ({ request }) => {
      commands.push(await request.json());
      return status === 200
        ? HttpResponse.json({ outcome: 'written' })
        : new HttpResponse(null, { status });
    },
  ),
);
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterAll(() => server.close());
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  applyReadings({}, []);
  applyArming({});
  commands.length = 0;
  status = 200;
});

const data = {
  modules: [],
  addresses: [{ id: 'a1', moduleId: 'm1', area: 'discreteInput', offset: 0 }],
  equipment: [
    { id: 'zone', name: '3F 保全區', subsystemId: 'safety', pageId: 'p' },
  ],
  points: [
    {
      id: 'ir',
      addressId: 'a1',
      equipmentId: 'zone',
      pointName: '紅外線 A',
      writable: false,
      decode: { kind: 'bit' },
      offText: '正常',
      onText: '偵測',
      unit: '',
      alarm: {
        ...emptyAlarm,
        enabled: true,
        condition: 'on',
        armingSwitch: true,
      },
    },
  ],
} as unknown as EquipmentData;

function Card({ armingControl = true }: { armingControl?: boolean }) {
  const device = useEquipmentDevice({
    equipment: data.equipment[0]!,
    data,
    permission: previewPermission,
    controlSummary: () => null,
    armingControl,
  });
  return (
    <div data-testid="card" data-disarmed={device.disarmed || undefined}>
      <DeviceCard device={device} />
    </div>
  );
}

const armingSwitch = () =>
  screen.getByRole<HTMLButtonElement>('switch', { name: /紅外線 A.*警報開關/ });

describe('監控卡片的警報開關', () => {
  it('顯示狀態、最後變更來源與下次排程，全部關閉時以虛線淡色樣式呈現', () => {
    applyReadings({ ir: 0 }, []);
    applyArming({
      ir: {
        armed: false,
        source: 'schedule',
        changedAt: '2026-12-24T08:00:00',
        next: { armed: true, at: '2026-12-24T18:00:00' },
      },
    });
    const { container } = render(<Card />);
    expect(armingSwitch().getAttribute('aria-checked')).toBe('false');
    expect(container.textContent).toMatch(/最後變更：排程 12\/24\s08:00/);
    expect(container.textContent).toMatch(/下次：12\/24\s18:00 警報開啟/);
    expect(
      screen.getByTestId('card').hasAttribute('data-disarmed'),
    ).toBeTruthy();
    expect(
      container.querySelector('.device-card__tile[data-disarmed]'),
    ).not.toBeNull();
  });

  it('沒有切換過也沒有排程時只標示尚未變更', () => {
    applyArming({ ir: { armed: true } });
    const { container } = render(<Card />);
    expect(armingSwitch().getAttribute('aria-checked')).toBe('true');
    expect(container.textContent).toContain('尚未變更');
    expect(container.textContent).not.toContain('下次');
    expect(
      screen.getByTestId('card').hasAttribute('data-disarmed'),
    ).toBeFalsy();
  });

  it('關閉前確認設備、點位與影響，確認後才送出命令', async () => {
    applyReadings({ ir: 0 }, []);
    applyArming({ ir: { armed: true } });
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    render(<Card />);
    fireEvent.click(armingSwitch());
    expect(confirm.mock.calls[0]![0]).toContain('3F 保全區－紅外線 A');
    expect(confirm.mock.calls[0]![0]).toContain('關閉後偵測不產生警報');
    await waitFor(() =>
      expect(armingSwitch().getAttribute('aria-checked')).toBe('false'),
    );
    expect(commands).toEqual([{ kind: 'arming', value: 0 }]);
    expect(screen.getByTestId('card').textContent).toContain('最後變更：手動');
  });

  it('取消確認時不送出命令，狀態不變', () => {
    applyArming({ ir: { armed: true } });
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    render(<Card />);
    fireEvent.click(armingSwitch());
    expect(armingSwitch().getAttribute('aria-checked')).toBe('true');
    expect(commands).toEqual([]);
  });

  it.each([
    [1, true],
    [0, false],
  ])('開啟時讀值為 %i，立即警報提醒為 %s', (value, warned) => {
    applyReadings({ ir: value }, []);
    applyArming({ ir: { armed: false } });
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    render(<Card />);
    fireEvent.click(armingSwitch());
    const message = String(confirm.mock.calls[0]![0]);
    expect(message).toContain('3F 保全區－紅外線 A');
    expect(message.includes('開啟後會立即產生警報')).toBe(warned);
  });

  it('命令被拒絕時顯示原因，開關維持原狀', async () => {
    status = 403;
    applyArming({ ir: { armed: true } });
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    render(<Card />);
    fireEvent.click(armingSwitch());
    expect((await screen.findByRole('alert')).textContent).toContain('權限');
    expect(armingSwitch().getAttribute('aria-checked')).toBe('true');
  });

  it('尚未取得伺服器的開關狀態時不可操作', () => {
    render(<Card />);
    expect(armingSwitch().disabled).toBe(true);
    expect(screen.getByTestId('card').textContent).toContain(
      '尚未取得開關狀態',
    );
  });

  it('預覽不送出命令', () => {
    const confirm = vi.spyOn(window, 'confirm');
    render(<Card armingControl={false} />);
    fireEvent.click(armingSwitch());
    expect(confirm).not.toHaveBeenCalled();
    expect(commands).toEqual([]);
  });
});

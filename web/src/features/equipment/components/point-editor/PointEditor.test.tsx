// @vitest-environment jsdom
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Address } from '@/features/communication';
import { emptyAlarm } from '@/features/equipment/model/point-draft';
import {
  type EquipmentData,
  type Point,
} from '@/features/equipment/model/equipment';
import type { PointProblem } from '@/features/equipment/api/equipment-source';
import { PointEditor } from './PointEditor';

let problems: PointProblem[] = [];
vi.mock('@/features/equipment/api/use-sync-status', async (importActual) => ({
  ...(await importActual<
    typeof import('@/features/equipment/api/use-sync-status')
  >()),
  useSyncStatus: () => ({ problems }),
}));

afterEach(cleanup);

const address: Address = {
  id: 'a1',
  moduleId: 'm1',
  area: 'coil',
  offset: 0,
  note: '',
};
const point: Point = {
  id: 'p1',
  addressId: 'a1',
  equipmentId: 'e1',
  pointName: '運轉',
  writable: false,
  decode: { kind: 'bit' },
  offText: '停止',
  onText: '運轉',
  unit: '',
  alarm: emptyAlarm,
};
const data: EquipmentData = {
  modules: [],
  addresses: [address],
  equipment: [{ id: 'e1', name: 'AHU-01', subsystemId: 'hvac', pageId: '' }],
  points: [point],
};
const links = {
  usageWarning: () => '',
  controlSummary: () => null,
  alarmTargetField: () => null,
};

const show = () =>
  render(
    <PointEditor
      point={point}
      address={address}
      data={data}
      onChange={vi.fn()}
      onRemoved={vi.fn()}
      links={links}
    />,
  );
const reject = (field: string | undefined, message: string): PointProblem => ({
  equipmentId: 'e1',
  pointId: 'p1',
  ...(field !== undefined && { field }),
  message,
});

it('數值點位可選擇記錄方式，狀態點位沒有這個選項', () => {
  problems = [];
  expect(show().queryByLabelText('記錄方式')).toBeNull();
  cleanup();
  const temperature: Point = {
    ...point,
    decode: { kind: 'analog', decimals: 1 },
    unit: '°C',
  };
  const onChange = vi.fn();
  const { getByLabelText } = render(
    <PointEditor
      point={temperature}
      address={{ ...address, area: 'analogInput' }}
      data={{ ...data, points: [temperature] }}
      onChange={onChange}
      onRemoved={vi.fn()}
      links={links}
    />,
  );
  fireEvent.change(getByLabelText('記錄方式'), { target: { value: 'change' } });
  const saved = onChange.mock.lastCall?.[0] as EquipmentData;
  expect(saved.points[0]?.history).toEqual({ changeBy: 0 });
});

describe('PointEditor 的伺服器錯誤顯示', () => {
  it('位址被拒絕：位址那一列變紅並在旁邊出現原因，頂端不重複列出', () => {
    problems = [reject('addressId', '位址已被「冰水主機」使用')];
    const { container } = show();
    const marked = container.querySelector('[data-invalid]');
    expect(marked?.querySelector('.point-address')).not.toBeNull();
    expect(marked?.textContent).toContain('位址已被「冰水主機」使用');
    expect(container.querySelectorAll('.field-error')).toHaveLength(0);
  });

  it('讀寫與警報被拒絕時，各自的欄位區塊變紅', () => {
    problems = [
      reject('writable', '此位址不能控制'),
      reject('alarm', '警報設定不完整'),
    ];
    const { container } = show();
    const texts = [...container.querySelectorAll('[data-invalid]')].map(
      (item) => item.textContent,
    );
    expect(texts.some((text) => text?.includes('此位址不能控制'))).toBe(true);
    expect(texts.some((text) => text?.includes('警報設定不完整'))).toBe(true);
  });

  it('沒有對應欄位的原因列在點位設定頂端', () => {
    problems = [reject(undefined, '點位內容不完整')];
    const { container } = show();
    expect(container.querySelector('[data-invalid]')).toBeNull();
    expect(container.querySelector('.field-error')?.textContent).toContain(
      '點位內容不完整',
    );
  });

  it('點位名稱沒填：輸入框當場變紅並在旁邊提示，不必等伺服器回覆', () => {
    problems = [];
    const { container } = render(
      <PointEditor
        point={{ ...point, pointName: '  ' }}
        address={address}
        data={data}
        onChange={vi.fn()}
        onRemoved={vi.fn()}
        links={links}
      />,
    );
    const marked = container.querySelector('[data-invalid]');
    expect(marked?.querySelector('input')).not.toBeNull();
    expect(marked?.textContent).toContain('請輸入點位名稱');
  });

  it('名稱太長也會標紅；名稱沒問題時伺服器的籠統訊息仍列在頂端', () => {
    problems = [reject(undefined, '點位內容不完整')];
    const long = render(
      <PointEditor
        point={{ ...point, pointName: 'x'.repeat(161) }}
        address={address}
        data={data}
        onChange={vi.fn()}
        onRemoved={vi.fn()}
        links={links}
      />,
    );
    expect(
      long.container.querySelector('[data-invalid]')?.textContent,
    ).toContain('160');
    long.unmount();
    const { container } = show();
    expect(container.querySelector('[data-invalid]')).toBeNull();
    expect(container.querySelector('.field-error')).not.toBeNull();
  });

  it('沒有被拒絕的原因時沒有任何紅色標示', () => {
    problems = [];
    const { container } = show();
    expect(container.querySelector('[data-invalid]')).toBeNull();
  });
});

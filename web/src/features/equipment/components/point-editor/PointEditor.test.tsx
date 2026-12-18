// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Address } from '@/features/communication';
import {
  emptyAlarm,
  type EquipmentData,
  type Point,
} from '../../model/equipment';
import type { PointProblem } from '../../api/equipment-source';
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

  it('沒有被拒絕的原因時沒有任何紅色標示', () => {
    problems = [];
    const { container } = show();
    expect(container.querySelector('[data-invalid]')).toBeNull();
  });
});

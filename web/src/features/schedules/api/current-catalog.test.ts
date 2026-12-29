import { beforeEach, expect, it, vi } from 'vitest';
import * as equipment from '@/features/equipment';
import { currentScheduleCatalog } from './current-catalog';

let state = {} as ReturnType<typeof equipment.currentEquipmentState>;
vi.mock('@/features/equipment', async (load) => {
  const actual = await load<typeof equipment>();
  return {
    ...actual,
    currentEquipmentState: vi.fn(() => state),
    loadEquipmentData: vi.fn(() => ({
      modules: [],
      addresses: [],
      ...state,
    })),
  };
});

const point = (id: string, unit: string) => ({
  id,
  addressId: '',
  equipmentId: 'e',
  pointName: '設定',
  writable: true,
  decode: equipment.defaultNumber,
  offText: '',
  onText: '',
  unit,
  alarm: equipment.emptyAlarm,
});
const withUnit = (unit: string) => ({
  equipment: [{ id: 'e', name: 'AHU', subsystemId: 'hvac', pageId: 'p' }],
  points: [point('set', unit)],
  revisions: {},
});

beforeEach(() => {
  state = withUnit('°C');
  vi.mocked(equipment.loadEquipmentData).mockClear();
});

it('設備資料沒變時共用同一份目錄，不重算', () => {
  const first = currentScheduleCatalog();
  expect(first.point('set')?.unit).toBe('°C');
  expect(currentScheduleCatalog()).toBe(first);
  expect(equipment.loadEquipmentData).toHaveBeenCalledTimes(1);
});

it('設備資料換過後重建', () => {
  currentScheduleCatalog();
  state = withUnit('%');
  expect(currentScheduleCatalog().point('set')?.unit).toBe('%');
});

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  defaultNumber,
  emptyAlarm,
  type EquipmentData,
  type Point,
} from '@/features/equipment';
import {
  buildCatalog,
  daysText,
  targetValid,
  valueText,
} from './control-target';

describe('可控制點位目錄', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  const point = (values: Partial<Point>) =>
    ({
      addressId: 'a',
      equipmentId: 'e',
      pointName: '',
      unit: '',
      writable: false,
      decode: { kind: 'bit' },
      alarm: emptyAlarm,
      onText: '',
      offText: '',
      ...values,
    }) as Point;
  const data = {
    modules: [],
    addresses: [],
    equipment: [{ id: 'e', name: '泵浦', subsystemId: 'fire', pageId: '3F' }],
    points: [
      point({
        id: 'run',
        pointName: '啟停',
        writable: true,
        onText: '運轉',
        offText: '停止',
        alarm: { ...emptyAlarm, armingSwitch: true },
      }),
      point({
        id: 'fault',
        pointName: '故障',
        alarm: { ...emptyAlarm, enabled: true, level: '重大' },
      }),
      point({
        id: 'pressure',
        pointName: '壓力',
        unit: 'bar',
        decode: defaultNumber,
      }),
    ],
  } as unknown as EquipmentData;
  const groups = [{ id: 'g', name: '消防', members: [] }];
  let catalog: ReturnType<typeof buildCatalog>;
  beforeEach(() => {
    catalog = buildCatalog(data, groups as never);
  });

  it('點位標示「設備－點位」，帶狀態文字、讀寫、警報開關與所在頁面', () => {
    expect(catalog.point('run')).toEqual({
      id: 'run',
      label: '泵浦－啟停',
      states: [
        { value: 0, text: '停止' },
        { value: 1, text: '運轉' },
      ],
      unit: '',
      writable: true,
      arming: true,
      subsystemId: 'fire',
      pageId: '3F',
    });
    expect(catalog.point('pressure')?.states).toBeUndefined();
    expect(catalog.point('none')).toBeUndefined();
  });

  it('警報來源列出警報群組與有等級的點位警報', () => {
    expect(catalog.alarms[0]).toEqual({
      source: 'group',
      id: 'g',
      label: '群組：消防',
    });
    expect(
      catalog.alarms
        .filter(({ source }) => source === 'point')
        .map(({ label }) => label),
    ).toEqual(['泵浦－故障（值為 1）']);
  });

  it('寫入值顯示狀態文字、警報開關或數值加單位，未設定為不動作', () => {
    expect(valueText(catalog, 'run', 1)).toBe('運轉');
    expect(valueText(catalog, 'run', 0, true)).toBe('警報關閉');
    expect(valueText(catalog, 'pressure', 3)).toBe('3 bar');
    expect(valueText(catalog, 'run', null)).toBe('不動作');
  });

  it('控制對象須存在且仍可控制，警報開關對象須仍提供警報開關', () => {
    expect(targetValid(catalog, 'run', false)).toBe(true);
    expect(targetValid(catalog, 'run', true)).toBe(true);
    expect(targetValid(catalog, 'fault', false)).toBe(false);
    expect(targetValid(catalog, 'fault', true)).toBe(false);
    expect(targetValid(catalog, 'none', false)).toBe(false);
  });
});

describe('星期的顯示文字', () => {
  it('常見組合以簡稱顯示，其餘依週日到週六列出', () => {
    expect(daysText([5, 1, 2, 3, 4])).toBe('週一至週五');
    expect(daysText([0, 1, 2, 3, 4, 5, 6])).toBe('每天');
    expect(daysText([6, 0])).toBe('週末');
    expect(daysText([3, 1])).toBe('週一、週三');
    expect(daysText([])).toBe('未選星期');
  });
});

import { describe, expect, it } from 'vitest';
import type { Catalog, CatalogPoint } from '@/features/automation/rule-catalog';
import { filterOptions, filterSchedules } from './schedule-filter';
import type { Schedule } from './schedule-store';

const point = (
  id: string,
  subsystemId: string,
  floorId: string,
): CatalogPoint => ({
  id,
  label: id,
  unit: '',
  writable: true,
  arming: false,
  subsystemId,
  floorId,
});
const points = [
  point('light', 'lighting', '3F'),
  point('ahu', 'hvac', '3F'),
  point('fan', 'hvac', '5F'),
];
const catalog: Catalog = {
  points,
  alarms: [],
  point: (id) => points.find((item) => item.id === id),
};
const schedule = (name: string, ...ids: string[]): Schedule => {
  const definition = {
    mode: 'weekly' as const,
    days: [1],
    targets: ids.map((pointId) => ({ pointId, arming: false })),
    entries: [],
    holidays: [],
  };
  return {
    id: name,
    name,
    draft: definition,
    published: definition,
    enabled: true,
  };
};
const schedules = [
  schedule('照明', 'light'),
  schedule('空調', 'ahu', 'fan'),
  schedule('空的'),
];

describe('排程篩選', () => {
  it('不篩選時列出全部，包含還沒有對象的排程', () => {
    expect(filterSchedules(catalog, schedules, {})).toHaveLength(3);
  });

  it('依子系統與頁面篩選，任一對象符合即列出', () => {
    expect(
      filterSchedules(catalog, schedules, { subsystemId: 'hvac' }).map(
        ({ name }) => name,
      ),
    ).toEqual(['空調']);
    expect(
      filterSchedules(catalog, schedules, { floorId: '5F' }).map(
        ({ name }) => name,
      ),
    ).toEqual(['空調']);
    expect(
      filterSchedules(catalog, schedules, {
        subsystemId: 'lighting',
        floorId: '5F',
      }),
    ).toEqual([]);
  });

  it('選項只列出排程有用到的子系統與頁面', () => {
    expect(filterOptions(catalog, schedules)).toEqual({
      subsystems: ['lighting', 'hvac'],
      floors: ['3F', '5F'],
    });
  });
});

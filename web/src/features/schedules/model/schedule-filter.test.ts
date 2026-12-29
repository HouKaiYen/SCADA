import { describe, expect, it } from 'vitest';
import type {
  ControlTargetCatalog,
  ControlTarget,
} from '@/features/control-targets';
import { filterOptions, filterSchedules } from './schedule-filter';
import type { Schedule } from '../api/schedule-api';

const point = (
  id: string,
  subsystemId: string,
  pageId: string,
): ControlTarget => ({
  id,
  label: id,
  unit: '',
  writable: true,
  arming: false,
  subsystemId,
  pageId,
});
const points = [
  point('light', 'lighting', '3F'),
  point('ahu', 'hvac', '3F'),
  point('fan', 'hvac', '5F'),
];
const catalog: ControlTargetCatalog = {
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
    revision: 1,
    hasDraft: false,
    targets: [],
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
      filterSchedules(catalog, schedules, { pageId: '5F' }).map(
        ({ name }) => name,
      ),
    ).toEqual(['空調']);
    expect(
      filterSchedules(catalog, schedules, {
        subsystemId: 'lighting',
        pageId: '5F',
      }),
    ).toEqual([]);
  });

  it('選項只列出排程有用到的子系統與頁面', () => {
    expect(filterOptions(catalog, schedules)).toEqual({
      subsystems: ['lighting', 'hvac'],
      pages: ['3F', '5F'],
    });
  });
});

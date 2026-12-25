import { describe, expect, it } from 'vitest';
import { groupTarget, resolveTarget, targetHref } from './alarm-target';

const pump = { subsystemId: 'fire', pageId: '3F' };
const page = (subsystemId: string, pageId: string) =>
  ({ kind: 'page', subsystemId, pageId }) as const;
const locate = { kind: 'locate' } as const;
// FP-01 出現在消防 3F（所在頁面）、給排水 3F 與消防總表
const appears = [
  { subsystemId: 'fire', pageId: '3F' },
  { subsystemId: 'water', pageId: '3F' },
  { subsystemId: 'fire', pageId: 'board' },
];

describe('點位警報的目標', () => {
  it('都未設定時為所在頁面', () => {
    expect(resolveTarget({}, pump, appears)).toEqual(page('fire', '3F'));
  });

  it('點位的設定優先於設備', () => {
    const equipment = { ...pump, alarmTarget: page('fire', 'board') };
    expect(resolveTarget({}, equipment, appears)).toEqual(
      page('fire', 'board'),
    );
    expect(resolveTarget({ alarmTarget: locate }, equipment, appears)).toEqual(
      locate,
    );
  });

  it('設定的頁面不再出現該設備時視為未設定', () => {
    const equipment = { ...pump, alarmTarget: page('water', '3F') };
    expect(resolveTarget({}, equipment, appears.slice(0, 1))).toEqual(
      page('fire', '3F'),
    );
    expect(
      resolveTarget(
        { alarmTarget: page('hvac', '5F') },
        { ...pump, alarmTarget: page('fire', 'board') },
        appears,
      ),
    ).toEqual(page('fire', 'board'));
  });
});

describe('警報群組的目標', () => {
  const boards = [
    { subsystemId: 'water', pageId: 'w', groups: ['g2'] },
    { subsystemId: 'fire', pageId: 'f', groups: ['g1', 'g2'] },
  ];

  it('取第一張放置該群組的總表（依子系統順序）', () => {
    expect(groupTarget('g2', boards)).toEqual(page('water', 'w'));
    expect(groupTarget('g1', boards)).toEqual(page('fire', 'f'));
  });

  it('沒有放上任何總表時不切換', () => {
    expect(groupTarget('g3', boards)).toBeUndefined();
  });
});

it('目標網址', () => {
  expect(targetHref(page('fire', '3F'), { pointId: 'p 1' })).toBe(
    '/monitoring/subsystems/fire?page=3F',
  );
  expect(targetHref(locate, { pointId: 'p 1' })).toBe(
    '/monitoring/alarm-location?point=p+1',
  );
  expect(targetHref(locate, { pointId: 'p', equipmentId: 'fp-01' })).toBe(
    '/monitoring/alarm-location?point=p&equipment=fp-01',
  );
  expect(targetHref(locate, { equipmentId: 'fp-01' })).toBe(
    '/monitoring/alarm-location?equipment=fp-01',
  );
});

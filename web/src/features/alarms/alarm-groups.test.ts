import { describe, expect, it } from 'vitest';
import { emptyAlarm, type AlarmLevel } from '@/features/equipment';
import {
  addFloorGroups,
  addGroup,
  addMembers,
  groupIcon,
  groupOf,
  type AlarmGroup,
} from './alarm-groups';
import type { AlarmRow } from './alarm-rows';
import { groupStatus, holdState, type SignalState } from './group-state';

const pages = ['B1', '3F', '13F'].map((name) => ({ id: name, name }));
const context = { pages, createId: (name: string) => name };
const row = (
  pointName: string,
  condition: string,
  level: AlarmLevel = '重大',
): AlarmRow => ({
  key: `${pointName}:${condition}`,
  condition,
  level,
  text: '',
  equipment: { id: 'e', name: '總機', subsystemId: 'fire', pageId: 'B1' },
  point: {
    id: pointName,
    addressId: 'a',
    equipmentId: 'e',
    pointName,
    writable: false,
    decode: { kind: 'bit' },
    offText: '',
    onText: '',
    unit: '',
    alarm: emptyAlarm,
  },
});
const smoke = row('3F 偵煙', '動作');
const heat = row('3F 偵溫', '動作', '一般');
const broken = row('3F 偵煙', '斷線', '一般');
const high = row('13F 偵煙', '動作');
const unknown = row('主機', '測試', '提示');
const summary = (groups: readonly AlarmGroup[]) =>
  groups.map(({ name, level, members }) => [name, level, members.length]);

describe('建立警報群組', () => {
  it('以共同的頁面與分類命名，等級取最高', () => {
    expect(addGroup([], [smoke, heat], context)[0]).toMatchObject({
      name: '3F 火警',
      level: '重大',
      pageId: '3F',
      category: '火警',
    });
  });

  it('一則警報只屬於一個群組', () => {
    const groups = addGroup([], [smoke, heat], context);
    expect(addGroup(groups, [smoke], context)).toEqual(groups);
    const next = addMembers(groups, '3F 火警', [smoke, high]);
    expect(next[0].members).toEqual([smoke.key, heat.key, high.key]);
  });

  it('依樓層與分類批次建立，無法判斷的不處理', () => {
    const { groups, skipped } = addFloorGroups(
      [],
      [smoke, heat, broken, high, unknown],
      context,
    );
    expect(summary(groups)).toEqual([
      ['3F 火警', '重大', 2],
      ['3F 故障', '一般', 1],
      ['13F 火警', '重大', 1],
    ]);
    expect(skipped).toBe(1);
    expect(groupOf(groups, unknown.key)).toBeUndefined();
  });

  it('再次批次建立時加入相同頁面與分類的群組，保留改過的名稱', () => {
    const [group] = addGroup([], [smoke], context);
    const renamed = [{ ...group, name: '三樓火警總點' }];
    expect(
      summary(addFloorGroups(renamed, [smoke, heat], context).groups),
    ).toEqual([['三樓火警總點', '重大', 2]]);
  });
});

describe('群組狀態', () => {
  const status = (states: Record<string, SignalState>) =>
    groupStatus([smoke, heat], ({ key }) => states[key] ?? 'normal');

  it('任一成員觸發即為觸發', () => {
    const result = status({ [heat.key]: 'active' });
    expect(result.state).toBe('active');
    expect(result.active).toEqual([heat]);
  });

  it('觸發後離線仍保留觸發，讀到正常才解除', () => {
    expect(holdState('offline', true)).toBe('held');
    expect(holdState('offline', false)).toBe('offline');
    expect(holdState('normal', true)).toBe('normal');
    expect(status({ [heat.key]: 'held' })).toMatchObject({
      state: 'active',
      offline: 1,
    });
  });

  it('有成員離線時不視為正常', () => {
    expect(status({ [heat.key]: 'offline' }).state).toBe('incomplete');
    expect(status({}).state).toBe('normal');
  });
});

describe('群組圖示', () => {
  const base = {
    id: 'g',
    name: '4F 火警',
    level: '重大',
    members: [],
  } as const;

  it('選過圖示時使用選的圖示', () => {
    expect(groupIcon({ ...base, icon: 'waterLevel' })).toBe('waterLevel');
  });

  it('未選時依分類預設：故障為故障圖示，其他為警報器', () => {
    expect(groupIcon({ ...base, category: '故障' })).toBe('fault');
    expect(groupIcon({ ...base, category: '火警' })).toBe('alarmHorn');
    expect(groupIcon(base)).toBe('alarmHorn');
  });
});

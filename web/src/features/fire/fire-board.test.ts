import { expect, it } from 'vitest';
import type { AlarmGroup } from '../alarms/alarm-groups';
import type { AlarmRow } from '../alarms/alarm-rows';
import { emptyAlarm } from '../io/io';
import {
  boardTiles,
  isOnBoard,
  ungroupedPanelRows,
  withMembers,
} from './fire-board';

const row = (key: string, firePanel: boolean): AlarmRow => ({
  key,
  condition: '動作',
  level: '重大',
  text: '',
  equipment: {
    id: key,
    name: key,
    subsystemId: 'fire',
    floorId: '3F',
    firePanel,
  },
  point: {
    id: key,
    addressId: key,
    equipmentId: key,
    pointName: key,
    writable: false,
    decode: { kind: 'bit' },
    offText: '',
    onText: '',
    unit: '',
    alarm: emptyAlarm,
  },
});
const rows = [
  row('偵煙', true),
  row('斷線', true),
  row('泵浦', false),
  row('新迴路', true),
];
const group = (
  id: string,
  level: AlarmGroup['level'],
  member: string,
  floorId?: string,
): AlarmGroup => ({ id, name: id, level, floorId, members: [member] });
const groups = [
  group('故障', '一般', '斷線', '3F'),
  group('火警', '重大', '偵煙', '3F'),
  group('泵浦群組', '重大', '泵浦'),
];
const floors = ['3F', '4F'].map((name) => ({ id: name, name }));
const board = withMembers(groups, rows);

it('含受信總機點位的群組預設放上，其他群組可自行加入或移除', () => {
  const shown = (choices: Record<string, boolean>) =>
    board
      .filter((item) => isOnBoard(item, choices))
      .map((item) => item.group.id);
  expect(shown({})).toEqual(['故障', '火警']);
  expect(shown({ 故障: false, 泵浦群組: true })).toEqual(['火警', '泵浦群組']);
});

it('同樓層的群組放在同一格且等級高的在前，未指定樓層的另成一格', () => {
  expect(
    boardTiles(board, floors).map(({ name, groups: own }) => [
      name,
      own.map((item) => item.group.id),
    ]),
  ).toEqual([
    ['3F', ['火警', '故障']],
    ['未指定樓層', ['泵浦群組']],
  ]);
});

it('找出受信總機尚未加入群組的警報，不含泵浦等設備', () => {
  expect(
    ungroupedPanelRows(rows, groups.slice(0, 2)).map(({ key }) => key),
  ).toEqual(['新迴路']);
});

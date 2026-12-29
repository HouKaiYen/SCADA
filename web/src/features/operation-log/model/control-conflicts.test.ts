import { expect, it } from 'vitest';
import {
  conflictQuery,
  conflictReason,
  gapText,
  type ControlConflict,
} from './control-conflicts';

const conflict: ControlConflict = {
  id: '1',
  target: 'AHU-01－啟停',
  first: {
    at: '2026-12-26T01:00:00Z',
    source: 'manual',
    name: '王小明',
    when: null,
    value: 1,
    valueText: '開',
  },
  second: {
    at: '2026-12-26T01:00:20Z',
    source: 'rule',
    name: '火警停空調',
    when: '成立時',
    value: 0,
    valueText: '關',
  },
  final: true,
};

it('說明誰先控制、多久後被誰改掉與目前結果', () => {
  expect(conflictReason(conflict)).toBe(
    '王小明 手動設為「開」，20 秒後被連動「火警停空調」（成立時）改為「關」；目前以「關」為準。',
  );
});

it('之後又被改掉時不說目前以它為準；沒有對應文字時顯示數值', () => {
  const text = conflictReason({
    ...conflict,
    final: false,
    second: {
      ...conflict.second,
      source: 'schedule',
      name: '夜間設定',
      when: null,
      value: 22.5,
      valueText: null,
    },
  });
  expect(text).toContain('被排程「夜間設定」改為「22.5」；之後又有其他控制');
});

it('相隔時間以分鐘與秒顯示', () => {
  const after = (at: string) =>
    gapText({ ...conflict, second: { ...conflict.second, at } });
  expect(after('2026-12-26T01:00:00.200Z')).toBe('1 秒');
  expect(after('2026-12-26T01:30:00Z')).toBe('30 分鐘');
  expect(after('2026-12-26T01:01:05Z')).toBe('1 分鐘 5 秒');
});

it('結束日期包含當天', () => {
  const { from, to } = conflictQuery({
    within: 600,
    from: '2026-12-26',
    to: '2026-12-26',
  });
  expect(Date.parse(to!) - Date.parse(from!)).toBe(86_400_000);
});

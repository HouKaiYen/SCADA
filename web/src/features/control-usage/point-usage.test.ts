import { describe, expect, it } from 'vitest';
import type { AutomationRule } from '@/features/automation/rule-store';
import type { Schedule } from '@/features/schedules/schedule-store';
import { isUsed, pointUsage, usageText } from './point-usage';

const definition = {
  mode: 'weekly' as const,
  days: [1],
  entries: [{ time: '08:00', values: [1, 0] }],
  holidays: [],
  targets: [
    { pointId: 'light', arming: false },
    { pointId: 'pir', arming: true },
  ],
};
const schedules: Schedule[] = [
  {
    id: 's1',
    name: '公共區照明',
    draft: definition,
    published: definition,
    enabled: true,
  },
];
const rules: AutomationRule[] = [
  {
    id: 'r1',
    name: '下班有人開走廊燈',
    enabled: true,
    draft: {
      nodes: [
        { id: 'p', config: { kind: 'point', pointId: 'pir' }, x: 0, y: 0 },
        {
          id: 'a',
          config: {
            kind: 'action',
            pointId: 'light',
            arming: false,
            onTrue: 1,
            onFalse: 0,
          },
          x: 0,
          y: 0,
        },
      ],
      edges: [],
    },
  },
];

describe('點位用途', () => {
  it('取消可控制時列出以它為控制對象的排程與連動', () => {
    expect(pointUsage('light', 'control', schedules, rules)).toEqual({
      schedules: ['公共區照明'],
      rules: ['下班有人開走廊燈'],
    });
  });

  it('取消警報開關只看警報開關對象；只當輸入的連動不算', () => {
    expect(pointUsage('pir', 'arming', schedules, rules)).toEqual({
      schedules: ['公共區照明'],
      rules: [],
    });
  });

  it('刪除點位時連動的輸入也算', () => {
    expect(pointUsage('pir', 'any', schedules, rules).rules).toEqual([
      '下班有人開走廊燈',
    ]);
  });

  it('沒被使用時不提示', () => {
    const usage = pointUsage('fan', 'control', schedules, rules);
    expect(isUsed(usage)).toBe(false);
    expect(usageText(usage, '取消可控制')).toBe('');
  });

  it('提示文字列出排程與連動名稱', () => {
    expect(
      usageText(pointUsage('light', 'control', schedules, rules), '改為唯讀'),
    ).toBe(
      '此點位被排程「公共區照明」、連動「下班有人開走廊燈」使用。改為唯讀後，這些排程與連動中的此對象會標示「對象無效」且不執行（其他對象照常執行）。',
    );
  });
});

it('多狀態點位的警報輸入也算引用', () => {
  const multi: AutomationRule[] = [
    {
      ...rules[0],
      draft: {
        nodes: [
          {
            id: 'al',
            config: {
              kind: 'alarm',
              source: 'point',
              id: JSON.stringify(['mode', '3']),
            },
            x: 0,
            y: 0,
          },
        ],
        edges: [],
      },
    },
  ];
  expect(pointUsage('mode', 'any', [], multi).rules).toHaveLength(1);
  expect(pointUsage('mod', 'any', [], multi).rules).toHaveLength(0);
});

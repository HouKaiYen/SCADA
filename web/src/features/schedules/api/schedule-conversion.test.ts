import { describe, expect, it } from 'vitest';
import type { ScheduleDefinition } from '../model/schedule';
import {
  fromApiDefinition,
  toApiDefinition,
  type ApiDefinition,
} from './schedule-conversion';

/** 伺服器回傳的版本 2 定義：四種動作、不動作（沒有列出的對象）、隔天。 */
const weekly: ApiDefinition = {
  name: '混合排程',
  mode: 'weekly',
  days: [1, 2, 3, 4, 5],
  targets: [
    { pointId: 'light', kind: 'control' },
    { pointId: 'button', kind: 'control' },
    { pointId: 'pir', kind: 'arming' },
  ],
  entries: [
    {
      time: '08:00',
      nextDay: false,
      actions: [
        { target: 0, op: 'set', value: 255 },
        { target: 1, op: 'pulse' },
        { target: 2, op: 'disarm' },
      ],
    },
    { time: '18:00', nextDay: false, actions: [{ target: 2, op: 'arm' }] },
    {
      time: '05:00',
      nextDay: true,
      actions: [{ target: 0, op: 'set', value: 0 }],
    },
  ],
  holidays: ['2026-12-25'],
};

const preview: ScheduleDefinition = {
  mode: 'weekly',
  days: [1, 2, 3, 4, 5],
  targets: [
    { pointId: 'light', arming: false },
    { pointId: 'button', arming: false, pulse: true },
    { pointId: 'pir', arming: true },
  ],
  entries: [
    { time: '08:00', values: [255, 1, 0] },
    { time: '18:00', values: [null, null, 1] },
    { time: '05:00', nextDay: true, values: [0, null, null] },
  ],
  holidays: ['2026-12-25'],
};

describe('預覽格式與 API 格式互轉', () => {
  it('API 的 actions 轉為 values：set、pulse、arm、disarm、不動作與隔天', () => {
    expect(fromApiDefinition(weekly)).toEqual(preview);
  });

  it('values 轉回 actions；null 不產生動作', () => {
    expect(toApiDefinition('混合排程', preview)).toEqual(weekly);
  });

  it('兩個方向往返不失真', () => {
    expect(toApiDefinition('混合排程', fromApiDefinition(weekly))).toEqual(
      weekly,
    );
    expect(fromApiDefinition(toApiDefinition('混合排程', preview))).toEqual(
      preview,
    );
  });

  it('虛擬按鍵與控制群組在畫面以前綴區分，送出時還原為種類', () => {
    const virtual: ApiDefinition = {
      ...weekly,
      targets: [
        { pointId: 'b1', kind: 'button' },
        { pointId: 'g1', kind: 'group' },
      ],
      entries: [
        {
          time: '18:00',
          nextDay: false,
          actions: [
            { target: 0, op: 'set', value: 1 },
            { target: 1, op: 'set', value: 1 },
          ],
        },
      ],
    };
    const shown = fromApiDefinition(virtual);
    expect(shown.targets).toEqual([
      { pointId: 'vbtn:b1', arming: false },
      { pointId: 'group:g1', arming: false },
    ]);
    expect(toApiDefinition('混合排程', shown)).toEqual(virtual);
  });

  it('單次排程往返：只送日期，不送星期', () => {
    const once: ApiDefinition = {
      name: '單次開啟',
      mode: 'once',
      date: '2026-12-31',
      targets: [{ pointId: 'pir', kind: 'arming' }],
      entries: [
        { time: '23:30', nextDay: false, actions: [{ target: 0, op: 'arm' }] },
      ],
      holidays: [],
    };
    expect(fromApiDefinition(once)).toMatchObject({
      mode: 'once',
      date: '2026-12-31',
      days: [],
    });
    expect(toApiDefinition('單次開啟', fromApiDefinition(once))).toEqual(once);
  });

  it('切換方式留下的欄位不會送出', () => {
    const switched = { ...preview, date: '2026-12-31' };
    expect(toApiDefinition('混合排程', switched).date).toBeUndefined();
    expect(
      toApiDefinition('混合排程', { ...switched, mode: 'once' }).days,
    ).toBeUndefined();
  });

  it('舊格式轉換的時間帶秒時取到分；沒有假日欄位時為空', () => {
    const legacy = fromApiDefinition({
      mode: 'weekly',
      days: [1],
      targets: [{ pointId: 'light', kind: 'control' }],
      entries: [
        {
          time: '18:00:30.5',
          actions: [{ target: 0, op: 'set', value: 1 }],
        },
      ],
      holidays: null,
    });
    expect(legacy.entries[0].time).toBe('18:00');
    expect(legacy.holidays).toEqual([]);
  });
});

import { describe, expect, it } from 'vitest';
import {
  overriddenManual,
  resultText,
  sourceNames,
  toRecord,
  type ApiControlRecord,
} from './control-history';

const record = (patch: Partial<ApiControlRecord>): ApiControlRecord => ({
  id: 'r1',
  at: '2026-12-15T09:00:00Z',
  source: 'manual',
  actor: '王小明',
  name: '王小明',
  value: 1,
  outcome: 'written',
  feedback: 'confirmed',
  reason: null,
  overriddenBy: null,
  ...patch,
});

describe('控制紀錄', () => {
  it('API 的 interlock 對應為連動，名稱取規則或排程名稱', () => {
    expect(
      toRecord(
        record({ source: 'interlock', actor: null, name: '連動 1234abcd' }),
      ),
    ).toMatchObject({ source: 'rule', actor: '連動 1234abcd' });
    expect(
      toRecord(record({ source: 'schedule', actor: null, name: '辦公區空調' })),
    ).toMatchObject({ source: 'schedule', actor: '辦公區空調' });
  });

  it('需量卸載的控制不標成手動，也不提示手動操作被改掉', () => {
    const by = {
      id: 'r2',
      at: '2026-12-15T09:00:20Z',
      source: 'manual',
      actor: '王小明',
      name: '王小明',
      value: 1,
    };
    const shed = toRecord(
      record({
        source: 'loadshedding',
        actor: null,
        name: '需量卸載第 2 階段',
        value: 0,
        overriddenBy: by,
      }),
    );
    expect(shed.source).toBe('loadShedding');
    expect(sourceNames[shed.source]).toBe('需量卸載');
    expect(overriddenManual([shed])).toBeUndefined();
  });

  it.each([
    ['skipped', null, 'holiday', '未執行（假日例外）'],
    ['rejected', null, 'outOfRange', '未執行（超出設定的範圍）'],
    ['skipped', null, 'paused', '未執行（連動全部暫停）'],
    ['skipped', null, 'noRules', '未執行（沒有連動使用）'],
    ['skipped', null, 'invalidTarget', '未執行（對象無效）'],
    ['rejected', null, 'forbidden', '未執行（權限不足）'],
    ['superseded', null, 'superseded', '未執行（被後續指令覆蓋）'],
    ['failed', null, 'writeFailed', '失敗（寫入失敗）'],
    ['written', 'timedOut', 'timedOut', '逾時'],
    ['failed', 'timedOut', 'timedOut', '逾時'],
    ['written', 'confirmed', null, '成功'],
    ['written', null, null, '成功'],
    ['pending', null, null, '處理中'],
  ])('結果 %s／%s／%s 顯示為 %s', (outcome, feedback, reason, text) => {
    expect(resultText(record({ outcome, feedback, reason }))).toBe(text);
  });

  it('手動操作 60 秒內被自動控制改掉時提示', () => {
    const by = {
      id: 'r2',
      at: '2026-12-15T09:00:20Z',
      source: 'interlock',
      actor: null,
      name: '火警停空調',
      value: 0,
    };
    const manual = toRecord(record({ overriddenBy: by }));
    expect(overriddenManual([manual])).toBe(manual);
    expect(manual.overriddenBy).toMatchObject({
      source: 'rule',
      actor: '火警停空調',
    });
    const later = toRecord(
      record({ overriddenBy: { ...by, at: '2026-12-15T09:05:00Z' } }),
    );
    const schedule = toRecord(record({ source: 'schedule', overriddenBy: by }));
    expect(overriddenManual([later, schedule])).toBeUndefined();
  });
});

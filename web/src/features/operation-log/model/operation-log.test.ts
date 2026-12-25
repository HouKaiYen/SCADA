import { describe, expect, it } from 'vitest';
import {
  actionText,
  operationQuery,
  reasonText,
  type OperationEntry,
} from './operation-log';

const entry = (next: Partial<OperationEntry>): OperationEntry => ({
  id: '1',
  at: '2026-12-24T01:00:00Z',
  source: 'manual',
  actor: 'admin',
  target: '空調箱－啟停',
  action: 'control',
  value: 0,
  valueText: '停止',
  result: 'success',
  reason: null,
  detail: null,
  scheduledAt: null,
  ...next,
});

describe('操作紀錄的文字', () => {
  it('控制以狀態文字顯示，沒有狀態文字時顯示數值', () => {
    expect(actionText(entry({}))).toBe('停止');
    expect(actionText(entry({ value: 26, valueText: null }))).toBe('26');
    expect(actionText(entry({ action: 'arming', valueText: '警報關閉' }))).toBe(
      '警報關閉',
    );
  });

  it('連動紀錄與管理操作以中文顯示，不露出代碼', () => {
    expect(actionText(entry({ action: 'log', detail: '火警停機' }))).toBe(
      '寫入紀錄：火警停機',
    );
    expect(actionText(entry({ action: 'rule' }))).toBe('規則未執行');
    expect(actionText(entry({ action: 'control.interlock-pause-all' }))).toBe(
      '全部暫停',
    );
    expect(actionText(entry({ action: 'schedule.publish' }))).toBe('發布排程');
    expect(actionText(entry({ action: 'alarm.acknowledge' }))).toBe('確認警報');
    const changed = entry({
      action: 'schedule.publish',
      detail: '08:00 → 07:30',
    });
    expect(actionText(changed)).toBe('發布排程：08:00 → 07:30');
    expect(reasonText(changed)).toBeUndefined();
    expect(actionText(entry({ action: 'something.new' }))).toBe('其他操作');
  });

  it('原因代碼轉中文並附補充說明，不重複', () => {
    expect(reasonText(entry({}))).toBeUndefined();
    expect(reasonText(entry({ reason: 'holiday' }))).toBe('假日例外');
    expect(
      reasonText(
        entry({
          reason: 'inputUnavailable',
          detail: '輸入資料不可用：回風溫度',
        }),
      ),
    ).toBe('輸入資料不可用：回風溫度');
    expect(
      reasonText(entry({ reason: 'writeFailed', detail: '設備無回應' })),
    ).toBe('寫入失敗：設備無回應');
    expect(
      reasonText(entry({ action: 'log', detail: '火警停機' })),
    ).toBeUndefined();
  });
});

describe('操作紀錄的查詢參數', () => {
  it('日期含起訖當天，轉成本地時間的起點與隔日起點', () => {
    expect(
      operationQuery({ from: '2026-12-01', to: '2026-12-02' }, undefined),
    ).toEqual({
      from: new Date(2026, 11, 1).toISOString(),
      to: new Date(2026, 11, 3).toISOString(),
      limit: 50,
    });
  });

  it('帶入子系統與設備篩選', () => {
    expect(
      operationQuery({ subsystem: 'lighting', equipment: 'e1' }, undefined),
    ).toEqual({ subsystem: 'lighting', equipment: 'e1', limit: 50 });
  });

  it('帶入篩選與游標，空白搜尋不送', () => {
    expect(
      operationQuery(
        { source: 'rule', result: 'missed', text: '  ' },
        '123_abc',
      ),
    ).toEqual({
      source: 'rule',
      result: 'missed',
      before: '123_abc',
      limit: 50,
    });
  });
});

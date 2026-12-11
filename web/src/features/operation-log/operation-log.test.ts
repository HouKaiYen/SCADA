import { describe, expect, it } from 'vitest';
import { demoRecords, filterRecords, fromToggle } from './operation-log';

describe('操作紀錄篩選', () => {
  const records = demoRecords();

  it('依來源篩選，連動紀錄都註明規則名稱', () => {
    const rules = filterRecords(records, { source: 'rule' });
    expect(rules.length).toBeGreaterThan(0);
    expect(rules.every(({ source }) => source === 'rule')).toBe(true);
    expect(rules.map(({ actor }) => actor)).toContain('火警停空調');
  });

  it('依結果篩選出錯過執行，含原定時間與不補做的原因', () => {
    const [missed] = filterRecords(records, { result: '錯過執行' });
    expect(missed.scheduledAt).toBeDefined();
    expect(missed.reason).toMatch('不補做');
  });

  it('文字比對操作人、名稱與對象', () => {
    expect(
      filterRecords(records, { text: 'AHU-01' }).length,
    ).toBeGreaterThanOrEqual(2);
    expect(filterRecords(records, { text: '管委會' })).toHaveLength(1);
  });

  it('日期區間含起訖當天', () => {
    const today = new Date();
    const pad = (value: number) => String(value).padStart(2, '0');
    const day = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
    const todays = filterRecords(records, { from: day, to: day });
    expect(todays.length).toBeGreaterThan(0);
    expect(
      todays.every(({ id }) => ['d1', 'd2', 'd3', 'd4', 'd5'].includes(id)),
    ).toBe(true);
  });

  it('連動開關紀錄轉為手動操作，對象為規則或總開關', () => {
    const record = fromToggle(
      {
        time: '2026-12-11T10:00:00.000Z',
        actor: 'demo（操作員）',
        target: '火警停空調',
        action: '停用',
      },
      0,
    );
    expect(record).toMatchObject({
      source: 'manual',
      actor: 'demo（操作員）',
      target: '連動「火警停空調」',
      action: '停用',
    });
  });
});

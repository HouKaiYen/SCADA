import { describe, expect, it } from 'vitest';
import { detailRows, monthsOf, shareOf, type ReportData } from './report';
import { reportSheets } from './report-sheets';

const at = (month: number, day: number, hour = 0) =>
  new Date(2026, month - 1, day, hour).toISOString();
const meter = (id: string, usage: number | null) => ({
  id,
  name: id,
  usage,
  partial: false,
  peak: null,
});
const sample: ReportData = {
  period: 'month',
  from: '2026-12-01',
  to: '2026-12-31',
  generatedAt: at(12, 27, 10),
  asOf: at(12, 27, 10),
  subsystems: null,
  usage: [
    {
      kind: 'electric',
      total: {
        ...meter('總表', 200),
        peak: { at: at(12, 3, 14), kw: 55.5 },
      },
      meters: [meter('=1+1', 50), meter('二樓', null)],
      virtualMeters: [],
      details: Array.from({ length: 31 }, (_, day) => (day < 2 ? 100 : null)),
      charge: {
        planName: '營業用（累進）',
        total: 812.4,
        months: 1,
        withoutContract: false,
      },
    },
  ],
  values: [
    {
      id: 'p1',
      name: '出風溫度',
      unit: '°C',
      equipmentId: 'e1',
      equipmentName: 'AHU-01',
      subsystemId: 'hvac',
      minimum: 20,
      average: 22.5,
      maximum: 25,
    },
  ],
  alarms: {
    total: 3,
    unacknowledged: 1,
    averageAckMinutes: 6,
    levels: [{ level: '重大', count: 1 }],
    subsystems: [{ id: 'hvac', name: '空調', count: 3 }],
    top: [{ name: '溫度過高', equipmentName: 'AHU-01', count: 2 }],
  },
  equipment: [
    {
      id: 'e1',
      name: 'AHU-01',
      subsystemId: 'hvac',
      operatingSeconds: 5400,
      overloadSeconds: 0,
      offlineSeconds: null,
    },
  ],
};

describe('期間', () => {
  it('試算的月份只到資料截至的月份', () => {
    expect(monthsOf(sample)).toEqual(['2026-12']);
    expect(
      monthsOf({ ...sample, period: 'year', from: '2026-01-01' }),
    ).toHaveLength(12);
    expect(
      monthsOf({
        ...sample,
        period: 'year',
        from: '2026-01-01',
        asOf: at(3, 5),
      }),
    ).toEqual(['2026-01', '2026-02', '2026-03']);
  });

  it('明細只列到資料截至的時間，並依期間標示', () => {
    const rows = detailRows(sample);
    expect(rows).toHaveLength(27);
    expect(rows[0]).toEqual({ label: '12/1', usage: [100] });
    expect(rows[26]).toEqual({ label: '12/27', usage: [null] });
    const day = { ...sample, period: 'day' as const, from: '2026-12-27' };
    expect(detailRows(day).map(({ label }) => label)).toHaveLength(11);
    expect(detailRows(day)[1]!.label).toBe('01:00');
    expect(detailRows({ ...sample, asOf: null })).toHaveLength(31);
    expect(detailRows({ ...sample, period: 'year' })[11]!.label).toBe('12 月');
  });

  it('佔比以總表計算，沒有總表或用量時不計', () => {
    const [report] = sample.usage!;
    expect(shareOf(report!, report!.meters[0]!)).toBe(25);
    expect(shareOf(report!, report!.meters[1]!)).toBeNull();
    expect(shareOf({ ...report!, total: null }, report!.meters[0]!)).toBeNull();
  });
});

describe('匯出的工作表', () => {
  const facts = [['期間', '2026 年 12 月']] as const;
  const sheets = reportSheets(
    sample,
    ['usage', 'values', 'alarms', 'equipment'],
    facts,
  );
  const sheet = (name: string) => sheets.find((item) => item.name === name)!;

  it('每個勾選的項目各有工作表，沒有勾選的不匯出', () => {
    expect(sheets.map(({ name }) => name)).toEqual([
      '報表資訊',
      '用電用水',
      '用電用水明細',
      '環境與設備數值',
      '警報統計',
      '設備運轉',
    ]);
    expect(
      reportSheets(sample, ['alarms'], facts).map(({ name }) => name),
    ).toEqual(['報表資訊', '警報統計']);
  });

  it('數量以數字儲存並標示單位，名稱以文字儲存', () => {
    expect(sheet('用電用水明細').headers).toEqual(['時間', '用電量（kWh）']);
    expect(sheet('用電用水明細').rows[0]).toEqual(['12/1', 100]);
    const [total, first] = sheet('用電用水').rows;
    expect(total!.slice(0, 5)).toEqual(['電', '總計', '總表', 200, 'kWh']);
    expect(total).toContain(812);
    expect(first!.slice(0, 6)).toEqual(['電', '各表', '=1+1', 50, 'kWh', 25]);
    expect(sheet('環境與設備數值').rows[0]).toEqual([
      'AHU-01',
      '出風溫度',
      20,
      22.5,
      25,
      '°C',
    ]);
  });

  it('總表本身是實體表時只列在總計，數字不留長尾小數', () => {
    const [report] = sample.usage!;
    const total = { ...meter('總表', 200.40000000000003) };
    const rows = reportSheets(
      {
        ...sample,
        usage: [{ ...report!, total, meters: [total, meter('一樓', 66.8)] }],
      },
      ['usage'],
      facts,
    )[1]!.rows;
    expect(rows.map((row) => row.slice(1, 6))).toEqual([
      ['總計', '總表', 200.4, 'kWh', null],
      ['各表', '一樓', 66.8, 'kWh', 33.333333],
    ]);
  });

  it('虛擬電表接在各表之後，類別標示為虛擬電表', () => {
    const [report] = sample.usage!;
    const virtual = {
      ...meter('空調', 80),
      peak: { at: at(12, 3, 14), kw: 20 },
    };
    const rows = reportSheets(
      { ...sample, usage: [{ ...report!, virtualMeters: [virtual] }] },
      ['usage'],
      facts,
    )[1]!.rows;
    expect(rows.map((row) => row.slice(1, 7))).toEqual([
      ['總計', '總表', 200, 'kWh', null, 55.5],
      ['各表', '=1+1', 50, 'kWh', 25, undefined],
      ['各表', '二樓', null, 'kWh', null, undefined],
      ['虛擬電表', '空調', 80, 'kWh', 40, 20],
    ]);
  });

  it('時數以小時匯出，沒有資料時留空而不是 0', () => {
    expect(sheet('設備運轉').rows[0]).toEqual(['AHU-01', 1.5, 0, null]);
    expect(sheet('用電用水').rows[2]![3]).toBeNull();
  });
});

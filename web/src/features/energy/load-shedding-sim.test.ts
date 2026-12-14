import { describe, expect, it } from 'vitest';
import {
  assignEquipment,
  defaultLoadShedding,
  setStageCount,
  type LoadShedding,
} from './load-shedding';
import { demoDemand, simulateShedding } from './load-shedding-sim';

// 門檻 450、復歸 400、卸載延遲 60 秒、復歸延遲 300 秒；各階段預估卸載 30、40、50 kW
const config = (): LoadShedding => {
  let value: LoadShedding = {
    ...defaultLoadShedding(),
    enabled: true,
    sourceId: 'm',
  };
  value = assignEquipment(value, 0, 'a');
  value = assignEquipment(value, 1, 'b');
  return assignEquipment(value, 2, 'c');
};
const minute = 60_000;
/** 每分鐘一筆 */
const series = (values: number[]) =>
  values.map((value, index) => ({ time: index * minute, value }));
const kinds = (run: ReturnType<typeof simulateShedding>) =>
  run.events.map(({ kind, stage }) => `${kind}${stage}`);

describe('需量卸載重播', () => {
  it('需量沒超過門檻時不卸載', () => {
    const run = simulateShedding(config(), series([300, 400, 449, 440]));
    expect(run.events).toEqual([]);
    expect(run.shed).toBe(0);
  });

  it('超過門檻但未滿延遲前不卸載，滿延遲才卸載第 1 階段', () => {
    const run = simulateShedding(config(), series([460, 460]));
    expect(kinds(run)).toEqual(['卸載1']);
    expect(run.events[0].time).toBe(minute);
  });

  it('前一階段卸完已回到門檻以下就不再卸載下一階段', () => {
    // 470 超過門檻，卸第 1 階段後有效需量 440 ≤ 450 → 目標達成
    const run = simulateShedding(config(), series([470, 470, 470, 470, 470]));
    expect(kinds(run)).toEqual(['卸載1']);
    expect(run.shed).toBe(1);
  });

  it('前一階段卸完仍高於門檻，再等一次延遲後卸下一階段', () => {
    // 520：卸第 1 階段後 490、卸第 2 階段後 450（不再高於 450）
    const run = simulateShedding(config(), series([520, 520, 520, 520, 520]));
    expect(kinds(run)).toEqual(['卸載1', '卸載2']);
    expect(run.events[1].time - run.events[0].time).toBe(minute);
  });

  it('需量一直很高時，依序卸完所有階段但不超過階段數', () => {
    const three = simulateShedding(config(), series(Array(8).fill(700)));
    expect(kinds(three)).toEqual(['卸載1', '卸載2', '卸載3']);
    const two = simulateShedding(
      setStageCount(config(), 2),
      series(Array(8).fill(700)),
    );
    expect(kinds(two)).toEqual(['卸載1', '卸載2']);
  });

  it('需量降到復歸值以下並滿復歸延遲後，依相反順序復歸', () => {
    const high = Array(8).fill(700) as number[];
    // 低於 400 − 該階段預估量 才復歸：先復歸第 3 階段（50），再第 2、第 1
    const low = Array(20).fill(300) as number[];
    const run = simulateShedding(config(), series([...high, ...low]));
    expect(kinds(run)).toEqual([
      '卸載1',
      '卸載2',
      '卸載3',
      '復歸3',
      '復歸2',
      '復歸1',
    ]);
    expect(run.shed).toBe(0);
  });

  it('復歸後會再超過復歸值時不復歸，避免來回動作', () => {
    // 有效需量 380 + 第 1 階段 30 = 410 ≥ 復歸值 400 → 不復歸
    const run = simulateShedding(
      config(),
      series([470, 470, ...Array(15).fill(410)]),
    );
    expect(kinds(run)).toEqual(['卸載1']);
    expect(run.shed).toBe(1);
  });
});

describe('卸載後的實際需量', () => {
  it('每個時間點一筆，卸載後需量下降、復歸後回升', () => {
    const values = [...Array(4).fill(470), ...Array(15).fill(300)];
    const run = simulateShedding(config(), series(values));
    expect(run.effective).toHaveLength(values.length);
    // 第 2 筆卸載第 1 階段（預估 30 kW）：470 → 440
    expect(run.effective[0].value).toBe(470);
    expect(run.effective[1].value).toBe(440);
    // 復歸後回到實際需量
    expect(run.effective.at(-1)?.value).toBe(300);
  });
});

describe('示範需量', () => {
  it('每 5 分鐘一筆共 288 筆，現在不在刻度上時再加一筆即時值，同樣參數產生相同資料', () => {
    const now = new Date(2026, 11, 14, 10, 2).getTime();
    const a = demoDemand('m', 450, now);
    expect(a).toHaveLength(289);
    expect(a[1].time - a[0].time).toBe(5 * minute);
    expect(a.at(-1)?.time).toBe(now);
    expect(demoDemand('m', 450, now)).toEqual(a);
    // 剛好在刻度上時不重複加
    const onGrid = new Date(2026, 11, 14, 10, 5).getTime();
    expect(demoDemand('m', 450, onGrid)).toHaveLength(288);
  });

  it('即時值隨現在變動，其他歷史點不變', () => {
    const t1 = new Date(2026, 11, 14, 10, 2, 0).getTime();
    const t2 = t1 + 5000;
    const a = demoDemand('m', 450, t1);
    const b = demoDemand('m', 450, t2);
    expect(b.slice(0, 288)).toEqual(a.slice(0, 288));
    expect(b.at(-1)?.time).not.toBe(a.at(-1)?.time);
  });
});

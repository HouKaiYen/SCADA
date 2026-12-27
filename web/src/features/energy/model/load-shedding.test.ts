import { describe, expect, it } from 'vitest';
import {
  assignEquipment,
  chooseSwitch,
  controllableEquipment,
  defaultLoadShedding,
  droppedStages,
  needsSaving,
  problemsOf,
  removedStages,
  setStageCount,
  unassignEquipment,
  updateStage,
  type LoadShedding,
} from './load-shedding';

const known = { meterIds: ['m1'], equipmentIds: ['e1', 'e2', 'e3'] };
const ready = () => {
  let config: LoadShedding = {
    ...defaultLoadShedding(),
    enabled: true,
    sourceId: 'm1',
  };
  config = assignEquipment(config, 0, 'e1');
  config = assignEquipment(config, 1, 'e2');
  config = assignEquipment(config, 2, 'e3');
  return config;
};

describe('預設與驗證', () => {
  it('預設為三階段且停用，有契約容量、共用門檻與各階段警報', () => {
    const config = defaultLoadShedding();
    expect(config.stageCount).toBe(3);
    expect(config.enabled).toBe(false);
    expect(config.contractKw).toBeGreaterThan(config.threshold!);
    expect(config.stages.map(({ alarmLevel }) => alarmLevel)).toEqual([
      '提示',
      '一般',
      '重大',
    ]);
    expect(config.stages[1].alarmText).toContain('第 2 階段');
    expect(problemsOf(config, known)).toEqual([]);
  });

  it('啟用且各階段完整時沒有問題', () => {
    expect(problemsOf(ready(), known)).toEqual([]);
  });

  it('啟用時須選電表，且每個階段至少一個設備', () => {
    const problems = problemsOf(
      { ...defaultLoadShedding(), enabled: true },
      known,
    );
    expect(problems).toContain('請選擇需量來源電表。');
    expect(
      problems.filter((text) => text.includes('至少加入一個設備')),
    ).toHaveLength(3);
  });

  it('卸載門檻不可超過契約容量，復歸值須低於門檻', () => {
    expect(problemsOf({ ...ready(), threshold: 600 }, known)).toContain(
      '卸載門檻不可超過契約容量。',
    );
    expect(problemsOf({ ...ready(), restoreBelow: 450 }, known)).toContain(
      '復歸值須大於 0 且低於卸載門檻。',
    );
    expect(problemsOf({ ...ready(), contractKw: 0 }, known)).toContain(
      '契約容量須大於 0。',
    );
  });

  it('每個階段都要有警報文字，預估卸載量不可為負', () => {
    const config = updateStage(updateStage(ready(), 0, { alarmText: ' ' }), 1, {
      estimatedKw: -1,
    });
    const problems = problemsOf(config, known);
    expect(problems).toContain('第 1 階段：請輸入警報文字。');
    expect(problems).toContain('第 2 階段：預估卸載量不可為負。');
  });

  it('兩階段時不檢查第三階段', () => {
    const config = setStageCount(
      updateStage(ready(), 2, { equipmentIds: [], alarmText: '' }),
      2,
    );
    expect(problemsOf(config, known)).toEqual([]);
  });

  it('已不存在的設備要提醒移除或替換', () => {
    expect(problemsOf(assignEquipment(ready(), 0, 'gone'), known)).toContain(
      '第 1 階段：設備已不存在，請移除或替換。',
    );
  });

  it('需量取樣間隔預設 5 秒，須為 1 到 30 秒的整數', () => {
    expect(defaultLoadShedding().sampleIntervalSec).toBe(5);
    for (const sampleIntervalSec of [null, 0, 31, 2.5])
      expect(problemsOf({ ...ready(), sampleIntervalSec }, known)).toContain(
        '需量取樣間隔須為 1 到 30 秒的整數。',
      );
    for (const sampleIntervalSec of [1, 30])
      expect(problemsOf({ ...ready(), sampleIntervalSec }, known)).toEqual([]);
  });

  it('卸載延遲至少 60 秒，沒有填的數值要提醒', () => {
    expect(problemsOf({ ...ready(), delaySec: 59 }, known)).toContain(
      '卸載延遲至少 60 秒。',
    );
    expect(problemsOf({ ...ready(), delaySec: 60 }, known)).toEqual([]);
    expect(problemsOf({ ...ready(), contractKw: null }, known)).toContain(
      '契約容量須大於 0。',
    );
    expect(problemsOf({ ...ready(), restoreDelaySec: null }, known)).toContain(
      '請填復歸延遲，且不可為負。',
    );
  });

  it('有多個啟停點又分不出來時要指定；指定後即可', () => {
    const switches = [{ equipmentId: 'e2', name: '泵浦', ambiguous: true }];
    expect(problemsOf(ready(), { ...known, switches })).toEqual([
      '第 2 階段：請指定「泵浦」的啟停點。',
    ]);
    const chosen = chooseSwitch(ready(), 1, 'e2', 'p9');
    expect(problemsOf(chosen, { ...known, switches })).toEqual([]);
    // 移到其他階段時一併帶走，移除設備時一併清掉
    expect(assignEquipment(chosen, 0, 'e2').stages[0].switchPoints).toEqual({
      e2: 'p9',
    });
    expect(unassignEquipment(chosen, 1, 'e2').stages[1].switchPoints).toEqual(
      {},
    );
  });
});

describe('設備群組', () => {
  it('同一設備只在一個階段，加入新階段時從原階段移出', () => {
    const config = assignEquipment(ready(), 1, 'e1');
    expect(config.stages[0].equipmentIds).toEqual([]);
    expect(config.stages[1].equipmentIds).toEqual(['e2', 'e1']);
  });

  it('可移除設備', () => {
    expect(unassignEquipment(ready(), 0, 'e1').stages[0].equipmentIds).toEqual(
      [],
    );
  });
});

describe('改為兩階段', () => {
  it('列出將被移除且有設備的階段，保留其設定以便改回三階段', () => {
    const config = ready();
    expect(removedStages(config, 2)).toEqual([
      { number: 3, equipmentIds: ['e3'] },
    ]);
    expect(removedStages(config, 3)).toEqual([]);
    expect(setStageCount(config, 2).stages[2].equipmentIds).toEqual(['e3']);
  });
});

describe('編輯畫面的規則', () => {
  it('可卸載的設備要有可控制點位，且不是電表', () => {
    const equipment = [{ id: 'e1' }, { id: 'e2' }, { id: 'm1', meter: {} }];
    const points = [
      { equipmentId: 'e1', writable: true },
      { equipmentId: 'e2', writable: false },
      { equipmentId: 'm1', writable: true },
    ];
    expect(controllableEquipment(equipment, points)).toEqual([{ id: 'e1' }]);
  });

  it('有改過、尚未儲存過或需要重新確認時要儲存', () => {
    const saved = ready();
    const server = { revision: 1, needsReview: false };
    expect(needsSaving(server, saved, saved)).toBe(false);
    expect(needsSaving({ ...server, revision: 0 }, saved, saved)).toBe(true);
    expect(needsSaving({ ...server, needsReview: true }, saved, saved)).toBe(
      true,
    );
    expect(needsSaving(server, setStageCount(saved, 2), saved)).toBe(true);
  });

  it('只有減少階段數才列出將被移除的階段', () => {
    const saved = ready();
    expect(droppedStages(saved, 2)).toEqual([
      { number: 3, equipmentIds: ['e3'] },
    ]);
    expect(droppedStages(saved, 3)).toEqual([]);
  });
});

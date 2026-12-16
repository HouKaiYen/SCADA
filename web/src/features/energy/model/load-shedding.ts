import type { AlarmLevel } from '@/features/equipment';

/**
 * 需量卸載設定：預覽以瀏覽器保存；正式版由伺服器保存並驗證設定權限。
 *
 * 流程：需量超過卸載門檻並持續卸載延遲後，卸載第 1 階段的設備群組；
 * 卸完若已回到門檻以下就停止，否則再等一次延遲，卸載下一階段。
 * 需量低於復歸值並持續復歸延遲後，依相反順序逐階段復歸。
 * 門檻與各延遲由所有階段共用。
 */
export type StageCount = 2 | 3;

export type Stage = {
  /** 卸載的設備群組（設備 id） */
  readonly equipmentIds: readonly string[];
  /** 這個階段卸載後預估可降低的需量（kW），用於判斷是否已達目標 */
  readonly estimatedKw: number;
  /** 卸載時產生的警報等級；復歸後自動解除 */
  readonly alarmLevel: AlarmLevel;
  readonly alarmText: string;
};

export type LoadShedding = {
  readonly enabled: boolean;
  /** 需量來源電表（設備 id，可為虛擬電表） */
  readonly sourceId?: string;
  readonly stageCount: StageCount;
  /** 契約容量（kW） */
  readonly contractKw: number;
  /** 需量超過此值（kW）開始計時卸載，所有階段共用 */
  readonly threshold: number;
  /** 超過門檻持續多久才卸載一個階段（秒） */
  readonly delaySec: number;
  /** 需量低於此值（kW）開始計時復歸 */
  readonly restoreBelow: number;
  /** 低於復歸值持續多久才復歸一個階段（秒） */
  readonly restoreDelaySec: number;
  /** 固定保存三組，只有前 stageCount 組生效；改回三階段時可保留原設定 */
  readonly stages: readonly [Stage, Stage, Stage];
};

const key = 'scada-preview-load-shedding-v2';

const stage = (
  number: number,
  estimatedKw: number,
  alarmLevel: AlarmLevel,
): Stage => ({
  equipmentIds: [],
  estimatedKw,
  alarmLevel,
  alarmText: `需量卸載：第 ${number} 階段已卸載`,
});

/** 未指定階段數時為三階段。 */
export const defaultLoadShedding = (): LoadShedding => ({
  enabled: false,
  stageCount: 3,
  contractKw: 500,
  threshold: 450,
  delaySec: 60,
  restoreBelow: 400,
  restoreDelaySec: 300,
  stages: [stage(1, 30, '提示'), stage(2, 40, '一般'), stage(3, 50, '重大')],
});

export function loadLoadShedding(): LoadShedding {
  const base = defaultLoadShedding();
  try {
    const raw = localStorage.getItem(key);
    if (raw) {
      const value = JSON.parse(raw) as Partial<LoadShedding>;
      return {
        ...base,
        ...value,
        // 缺少階段數的舊資料視為三階段
        stageCount: value.stageCount === 2 ? 2 : 3,
        stages: base.stages.map((item, index) => ({
          ...item,
          ...value.stages?.[index],
        })) as unknown as LoadShedding['stages'],
      };
    }
  } catch {
    // 資料損毀時回到預設
  }
  return base;
}

export function saveLoadShedding(config: LoadShedding) {
  localStorage.setItem(key, JSON.stringify(config));
}

export const activeStages = (config: LoadShedding) =>
  config.stages.slice(0, config.stageCount);

/** 改為較少階段時會被移除、且仍有設備的階段（1 起算的階段編號）。 */
export function removedStages(config: LoadShedding, next: StageCount) {
  return config.stages
    .map((item, index) => ({ number: index + 1, item }))
    .filter(({ number, item }) => number > next && item.equipmentIds.length > 0)
    .map(({ number, item }) => ({
      number,
      equipmentIds: item.equipmentIds,
    }));
}

export function setStageCount(
  config: LoadShedding,
  stageCount: StageCount,
): LoadShedding {
  return { ...config, stageCount };
}

export function updateStage(
  config: LoadShedding,
  index: number,
  patch: Partial<Stage>,
): LoadShedding {
  return {
    ...config,
    stages: config.stages.map((item, at) =>
      at === index ? { ...item, ...patch } : item,
    ) as unknown as LoadShedding['stages'],
  };
}

/** 加入設備；同一設備只能在一個階段，已在其他階段時先從該階段移出。 */
export function assignEquipment(
  config: LoadShedding,
  index: number,
  equipmentId: string,
): LoadShedding {
  return {
    ...config,
    stages: config.stages.map((item, at) => {
      const rest = item.equipmentIds.filter((id) => id !== equipmentId);
      return {
        ...item,
        equipmentIds: at === index ? [...rest, equipmentId] : rest,
      };
    }) as unknown as LoadShedding['stages'],
  };
}

export function unassignEquipment(
  config: LoadShedding,
  index: number,
  equipmentId: string,
): LoadShedding {
  return updateStage(config, index, {
    equipmentIds: config.stages[index].equipmentIds.filter(
      (id) => id !== equipmentId,
    ),
  });
}

/**
 * 啟用時需通過的檢查；停用時不檢查，保留設定。
 * 儲存不看設備目前狀態，只檢查設備與電表是否存在。
 */
export function problemsOf(
  config: LoadShedding,
  known: {
    readonly meterIds: readonly string[];
    readonly equipmentIds: readonly string[];
  },
): string[] {
  if (!config.enabled) return [];
  const problems: string[] = [];
  if (!config.sourceId || !known.meterIds.includes(config.sourceId))
    problems.push('請選擇需量來源電表。');
  if (!(config.contractKw > 0)) problems.push('契約容量須大於 0。');
  if (!(config.threshold > 0)) problems.push('卸載門檻須大於 0。');
  else if (config.threshold > config.contractKw)
    problems.push('卸載門檻不可超過契約容量。');
  if (!(config.restoreBelow > 0 && config.restoreBelow < config.threshold))
    problems.push('復歸值須大於 0 且低於卸載門檻。');
  if (!(config.delaySec >= 0) || !(config.restoreDelaySec >= 0))
    problems.push('延遲秒數不可為負。');
  const used = new Set<string>();
  activeStages(config).forEach((item, index) => {
    const label = `第 ${index + 1} 階段`;
    if (item.equipmentIds.length === 0)
      problems.push(`${label}：請至少加入一個設備。`);
    if (!(item.estimatedKw >= 0))
      problems.push(`${label}：預估卸載量不可為負。`);
    if (!item.alarmText.trim()) problems.push(`${label}：請輸入警報文字。`);
    for (const id of item.equipmentIds) {
      if (!known.equipmentIds.includes(id))
        problems.push(`${label}：設備已不存在，請移除或替換。`);
      if (used.has(id)) problems.push(`${label}：設備重複出現在多個階段。`);
      used.add(id);
    }
  });
  return [...new Set(problems)];
}

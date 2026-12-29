import type { AlarmLevel } from '@/features/equipment';
import type { DemandSettings } from '../api/demand-shedding';

/**
 * 需量卸載設定的編輯內容。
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
  /** 工程人員指定的啟停點（設備 id → 點位 id）；其餘由系統判斷 */
  readonly switchPoints: Readonly<Record<string, string>>;
  /** 這個階段卸載後預估可降低的需量（kW），用於判斷是否已達目標 */
  readonly estimatedKw: number | null;
  /** 卸載時產生的警報等級；復歸後自動解除 */
  readonly alarmLevel: AlarmLevel;
  readonly alarmText: string;
};

/** 尚未填的數值為 null。 */
export type LoadShedding = {
  readonly enabled: boolean;
  /** 需量來源電表（設備 id，可為虛擬電表） */
  readonly sourceId?: string;
  readonly stageCount: StageCount;
  /** 契約容量（kW） */
  readonly contractKw: number | null;
  /** 需量超過此值（kW）開始計時卸載，所有階段共用 */
  readonly threshold: number | null;
  /** 超過門檻持續多久才卸載一個階段（秒） */
  readonly delaySec: number | null;
  /** 需量低於此值（kW）開始計時復歸 */
  readonly restoreBelow: number | null;
  /** 低於復歸值持續多久才復歸一個階段（秒） */
  readonly restoreDelaySec: number | null;
  /** 每隔幾秒依需量判斷一次 */
  readonly sampleIntervalSec: number | null;
  /** 固定保存三組，只有前 stageCount 組生效；改回三階段時可保留原設定 */
  readonly stages: readonly [Stage, Stage, Stage];
};

const stage = (
  number: number,
  estimatedKw: number,
  alarmLevel: AlarmLevel,
): Stage => ({
  equipmentIds: [],
  switchPoints: {},
  estimatedKw,
  alarmLevel,
  alarmText: `需量卸載：第 ${number} 階段已卸載`,
});

/** 第一次設定時的建議值；未指定階段數時為三階段。 */
export const defaultLoadShedding = (): LoadShedding => ({
  enabled: false,
  stageCount: 3,
  contractKw: 500,
  threshold: 450,
  delaySec: 60,
  restoreBelow: 400,
  restoreDelaySec: 300,
  sampleIntervalSec: 5,
  stages: [stage(1, 30, '提示'), stage(2, 40, '一般'), stage(3, 50, '重大')],
});

/** 伺服器的設定轉為編輯內容；從未儲存過時帶入建議值。 */
export function toDraft(settings: DemandSettings): LoadShedding {
  const base = defaultLoadShedding();
  if (settings.revision === 0) return base;
  return {
    enabled: settings.enabled,
    sourceId: settings.sourceId ?? undefined,
    stageCount: settings.stageCount,
    contractKw: settings.contractKw,
    threshold: settings.thresholdKw,
    delaySec: settings.delaySec,
    restoreBelow: settings.restoreBelowKw,
    restoreDelaySec: settings.restoreDelaySec,
    sampleIntervalSec: settings.sampleIntervalSec,
    stages: base.stages.map((item, index) => {
      const saved = settings.stages[index];
      return saved
        ? {
            equipmentIds: saved.deviceIds,
            switchPoints: Object.fromEntries(
              saved.switchPoints.map(({ equipmentId, pointId }) => [
                equipmentId,
                pointId,
              ]),
            ),
            estimatedKw: saved.estimatedKw,
            alarmLevel: saved.alarmLevel,
            alarmText: saved.alarmText,
          }
        : item;
    }) as unknown as LoadShedding['stages'],
  };
}

export const toSettings = (
  config: LoadShedding,
  revision: number,
): Omit<DemandSettings, 'needsReview'> => ({
  revision,
  enabled: config.enabled,
  stageCount: config.stageCount,
  sourceId: config.sourceId ?? null,
  contractKw: config.contractKw,
  thresholdKw: config.threshold,
  delaySec: config.delaySec,
  restoreBelowKw: config.restoreBelow,
  restoreDelaySec: config.restoreDelaySec,
  sampleIntervalSec: config.sampleIntervalSec,
  stages: config.stages.map(({ equipmentIds, switchPoints, ...item }) => ({
    ...item,
    deviceIds: equipmentIds,
    switchPoints: Object.entries(switchPoints).map(
      ([equipmentId, pointId]) => ({ equipmentId, pointId }),
    ),
  })),
});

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

const without = (item: Stage, equipmentId: string): Stage => ({
  ...item,
  equipmentIds: item.equipmentIds.filter((id) => id !== equipmentId),
  switchPoints: Object.fromEntries(
    Object.entries(item.switchPoints).filter(([id]) => id !== equipmentId),
  ),
});

/** 加入設備；同一設備只能在一個階段，已在其他階段時連同指定的啟停點移過來。 */
export function assignEquipment(
  config: LoadShedding,
  index: number,
  equipmentId: string,
): LoadShedding {
  const point = config.stages
    .map(({ switchPoints }) => switchPoints[equipmentId])
    .find(Boolean);
  return {
    ...config,
    stages: config.stages.map((item, at) => {
      const rest = without(item, equipmentId);
      return at === index
        ? {
            ...rest,
            equipmentIds: [...rest.equipmentIds, equipmentId],
            switchPoints: {
              ...rest.switchPoints,
              ...(point && { [equipmentId]: point }),
            },
          }
        : rest;
    }) as unknown as LoadShedding['stages'],
  };
}

export const unassignEquipment = (
  config: LoadShedding,
  index: number,
  equipmentId: string,
) => updateStage(config, index, without(config.stages[index]!, equipmentId));

/** 指定一台設備的啟停點；空白代表交給系統判斷。 */
export function chooseSwitch(
  config: LoadShedding,
  index: number,
  equipmentId: string,
  pointId: string,
): LoadShedding {
  const { switchPoints } = without(config.stages[index]!, equipmentId);
  return updateStage(config, index, {
    switchPoints: pointId
      ? { ...switchPoints, [equipmentId]: pointId }
      : switchPoints,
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
    /** 各設備的啟停點是否分不出來，需要指定 */
    readonly switches?: readonly {
      readonly equipmentId: string;
      readonly name: string;
      readonly ambiguous: boolean;
    }[];
  },
): string[] {
  if (!config.enabled) return [];
  const problems: string[] = [];
  if (!config.sourceId || !known.meterIds.includes(config.sourceId))
    problems.push('請選擇需量來源電表。');
  const contract = config.contractKw ?? 0;
  const threshold = config.threshold ?? 0;
  const restoreBelow = config.restoreBelow ?? 0;
  if (!(contract > 0)) problems.push('契約容量須大於 0。');
  if (!(threshold > 0)) problems.push('卸載門檻須大於 0。');
  else if (threshold > contract) problems.push('卸載門檻不可超過契約容量。');
  if (!(restoreBelow > 0 && restoreBelow < threshold))
    problems.push('復歸值須大於 0 且低於卸載門檻。');
  if (!((config.delaySec ?? 0) >= 60)) problems.push('卸載延遲至少 60 秒。');
  if (!((config.restoreDelaySec ?? -1) >= 0))
    problems.push('請填復歸延遲，且不可為負。');
  const interval = config.sampleIntervalSec ?? 0;
  if (!Number.isInteger(interval) || interval < 1 || interval > 30)
    problems.push('需量取樣間隔須為 1 到 30 秒的整數。');
  const used = new Set<string>();
  activeStages(config).forEach((item, index) => {
    const label = `第 ${index + 1} 階段`;
    if (item.equipmentIds.length === 0)
      problems.push(`${label}：請至少加入一個設備。`);
    if (!((item.estimatedKw ?? -1) >= 0))
      problems.push(`${label}：預估卸載量不可為負。`);
    if (!item.alarmText.trim()) problems.push(`${label}：請輸入警報文字。`);
    for (const id of item.equipmentIds) {
      if (!known.equipmentIds.includes(id))
        problems.push(`${label}：設備已不存在，請移除或替換。`);
      if (used.has(id)) problems.push(`${label}：設備重複出現在多個階段。`);
      used.add(id);
      const device = known.switches?.find((entry) => entry.equipmentId === id);
      if (device?.ambiguous && !item.switchPoints[id])
        problems.push(`${label}：請指定「${device.name}」的啟停點。`);
    }
  });
  return [...new Set(problems)];
}

/** 可卸載的設備：有可控制（寫入）點位的設備，不含電表本身。 */
export const controllableEquipment = <
  T extends { readonly id: string; readonly meter?: unknown },
>(
  equipment: readonly T[],
  points: readonly {
    readonly equipmentId: string;
    readonly writable?: boolean;
  }[],
): T[] =>
  equipment.filter(
    ({ id, meter }) =>
      !meter &&
      points.some(
        ({ equipmentId, writable }) => equipmentId === id && writable,
      ),
  );

/** 是否需要儲存；第一次設定時帶入的建議值也還沒儲存。 */
export const needsSaving = (
  server: Pick<DemandSettings, 'revision' | 'needsReview'>,
  draft: LoadShedding,
  saved: LoadShedding,
) =>
  server.revision === 0 ||
  server.needsReview ||
  JSON.stringify(draft) !== JSON.stringify(saved);

/** 目前儲存的設定比選擇的階段數多時，將被移除的階段與設備。 */
export const droppedStages = (saved: LoadShedding, next: StageCount) =>
  saved.stageCount > next ? removedStages(saved, next) : [];

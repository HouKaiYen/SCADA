import { currentActor } from '@/features/auth';
import { autoLayout, fromForm, type RuleGraph } from '../model/rule-graph';

/** 預覽中的連動規則；正式版由伺服器保存並執行。 */
export type AutomationRule = {
  readonly id: string;
  readonly name: string;
  /** 編輯中的內容（草稿） */
  readonly draft: RuleGraph;
  /** 已發布的內容；未發布過為 undefined */
  readonly published?: RuleGraph;
  readonly enabled: boolean;
  /** 最後觸發時間（ISO） */
  readonly lastTriggered?: string;
};

const key = 'scada-preview-automation-rules';

export const hasDraft = (rule: AutomationRule) =>
  !rule.published ||
  JSON.stringify(rule.published) !== JSON.stringify(rule.draft);

let counter = 0;
export const createNodeId = () => `n${Date.now().toString(36)}${++counter}`;

const firePoint = 'fi-01-holdingRegister-0-火警';
const pir = 'io-1f-discreteInput-0-紅外線 A';
const corridorLight = 'io-3f-coil-16-迴路 1 開關';
const ahuRun = 'io-b1a-coil-16-啟停';
const returnAir = 'ddc-01-inputRegister-0-回風溫度';
const exhaustFan = 'io-b1a-coil-17-啟停';
const ahuSetpoint = 'ddc-01-holdingRegister-0-溫度設定';

/** 示範：同一個回風溫度接到兩個比較，各自控制不同設備（只能以節點檢視編輯）。 */
const hotReturnAir: RuleGraph = autoLayout({
  nodes: [
    { id: 't', config: { kind: 'point', pointId: returnAir }, x: 0, y: 0 },
    { id: 'c28', config: { kind: 'compare', op: 'gt', value: 28 }, x: 0, y: 0 },
    { id: 'c32', config: { kind: 'compare', op: 'gt', value: 32 }, x: 0, y: 0 },
    { id: 's', config: { kind: 'sustain', seconds: 60 }, x: 0, y: 0 },
    {
      id: 'fan',
      config: {
        kind: 'action',
        pointId: exhaustFan,
        arming: false,
        onTrue: 1,
        onFalse: 0,
      },
      x: 0,
      y: 0,
    },
    {
      id: 'set',
      config: {
        kind: 'action',
        pointId: ahuSetpoint,
        arming: false,
        onTrue: 22,
        onFalse: 26,
      },
      x: 0,
      y: 0,
    },
  ],
  edges: [
    { from: 't', to: 'c28' },
    { from: 't', to: 'c32' },
    { from: 'c28', to: 's' },
    { from: 's', to: 'fan' },
    { from: 'c32', to: 'set' },
  ],
});

function demoRules(): AutomationRule[] {
  const fire = fromForm(
    {
      when: {
        type: 'group',
        op: 'and',
        items: [{ type: 'alarm', source: 'point', id: firePoint }],
      },
      sustain: 0,
      offDelay: 0,
      actions: [{ pointId: ahuRun, arming: false, onTrue: 0, onFalse: null }],
      notices: [{ level: null, text: '火警連動：空調箱 AHU-01 停止運轉' }],
    },
    createNodeId,
  );
  const light = fromForm(
    {
      when: {
        type: 'group',
        op: 'and',
        items: [
          { type: 'time', days: [1, 2, 3, 4, 5], from: '18:00', to: '08:00' },
          { type: 'point', pointId: pir, op: 'eq', value: 1 },
        ],
      },
      sustain: 5,
      offDelay: 120,
      actions: [
        { pointId: corridorLight, arming: false, onTrue: 1, onFalse: 0 },
      ],
    },
    createNodeId,
  );
  // 範例：回風溫度高於溫度設定值（兩個點位互比）時啟動排風機
  const aboveSetpoint = fromForm(
    {
      when: {
        type: 'group',
        op: 'and',
        items: [
          {
            type: 'point',
            pointId: returnAir,
            op: 'gt',
            value: null,
            valuePointId: ahuSetpoint,
          },
        ],
      },
      sustain: 0,
      offDelay: 0,
      actions: [{ pointId: exhaustFan, arming: false, onTrue: 1, onFalse: 0 }],
    },
    createNodeId,
  );
  return [
    {
      id: 'demo-above-setpoint',
      name: '回風溫度高於設定值排風',
      draft: aboveSetpoint,
      enabled: false,
    },
    {
      id: 'demo-fire-ahu',
      name: '火警停空調',
      draft: fire,
      published: fire,
      enabled: true,
      lastTriggered: '2026-12-09T14:12:00',
    },
    {
      id: 'demo-night-light',
      name: '下班有人開走廊燈',
      draft: light,
      published: light,
      enabled: true,
      lastTriggered: '2026-12-10T19:40:00',
    },
    {
      id: 'demo-hot-air',
      name: '回風高溫排風與降溫',
      draft: hotReturnAir,
      enabled: false,
    },
  ];
}

export function loadRules(): AutomationRule[] {
  try {
    const stored = JSON.parse(localStorage.getItem(key) ?? 'null');
    if (Array.isArray(stored)) return stored as AutomationRule[];
  } catch {
    // 讀不到時用示範資料
  }
  return demoRules();
}

export function saveRules(rules: readonly AutomationRule[]) {
  localStorage.setItem(key, JSON.stringify(rules));
}

export const emptyRule = (name: string): AutomationRule => ({
  id: crypto.randomUUID(),
  name,
  draft: { nodes: [], edges: [] },
  enabled: false,
});

const pausedKey = 'scada-preview-automation-paused';

/** 連動總開關：暫停時所有連動都不執行（調機或保養用）。 */
export const loadPaused = () => localStorage.getItem(pausedKey) === 'true';

export function savePaused(paused: boolean) {
  localStorage.setItem(pausedKey, String(paused));
}

/** 連動開關的操作紀錄（預覽保存在瀏覽器；正式版寫入伺服器的操作紀錄）。 */
export type ToggleRecord = {
  readonly time: string;
  /** 操作人 */
  readonly actor: string;
  /** 規則名稱，或「連動總開關」 */
  readonly target: string;
  readonly action: '啟用' | '停用' | '全部暫停' | '恢復運作';
};

const togglesKey = 'scada-preview-automation-toggles';

/** 目前登入的操作人；預覽只有示範帳號與角色。 */
export function loadToggles(): ToggleRecord[] {
  try {
    const stored = JSON.parse(localStorage.getItem(togglesKey) ?? '[]');
    return Array.isArray(stored) ? (stored as ToggleRecord[]) : [];
  } catch {
    return [];
  }
}

export function recordToggle(
  target: string,
  action: ToggleRecord['action'],
): ToggleRecord[] {
  const next = [
    { time: new Date().toISOString(), actor: currentActor(), target, action },
    ...loadToggles(),
  ].slice(0, 50);
  localStorage.setItem(togglesKey, JSON.stringify(next));
  return next;
}

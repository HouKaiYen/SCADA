import type { IconKind, IconState } from '@/shared/floor-plan';
import type { Decoding } from './equipment';

export type IconOption = { kind: IconKind; label: string };

export type IconGroup = { name: string; icons: IconOption[] };

/** 雙狀態圖示：值為 0 與 1 時外觀不同。 */
const binaryGroups: IconGroup[] = [
  {
    name: '設備運轉',
    icons: [
      { kind: 'fan', label: '風機' },
      { kind: 'pump', label: '泵浦' },
      { kind: 'acSwitch', label: '空調' },
      { kind: 'generator', label: '發電機' },
      { kind: 'elevator', label: '電梯' },
      { kind: 'elevatorUp', label: '電梯上行' },
      { kind: 'elevatorDown', label: '電梯下行' },
      { kind: 'alarmHorn', label: '警報器' },
    ],
  },
  {
    name: '開關與門窗',
    icons: [
      { kind: 'light', label: '照明' },
      { kind: 'areaLight', label: '區域照明' },
      { kind: 'pointLight', label: '燈具' },
      { kind: 'switch', label: '開關' },
      { kind: 'breaker', label: '斷路器' },
      { kind: 'door', label: '門' },
      { kind: 'shutter', label: '鐵捲門' },
      { kind: 'window', label: '窗' },
    ],
  },
  {
    name: '偵測與異常',
    icons: [
      { kind: 'fault', label: '故障' },
      { kind: 'sos', label: '緊急求救' },
      { kind: 'pushButton', label: '押扣' },
      { kind: 'infrared', label: '紅外線' },
      { kind: 'glassBreak', label: '玻璃破碎' },
      { kind: 'carbonMonoxide', label: '一氧化碳' },
      { kind: 'gasLeak', label: '瓦斯' },
      { kind: 'waterLeak', label: '漏水' },
      { kind: 'flood', label: '淹水' },
      { kind: 'filter', label: '濾網' },
    ],
  },
];

/** 單純圖示：外觀不隨 0、1 改變，用於數值、多狀態點位或辨識設備。 */
const plainGroups: IconGroup[] = [
  {
    name: '設備',
    icons: [
      { kind: 'normal', label: '通用狀態' },
      { kind: 'meter', label: '電表' },
      { kind: 'waterMeter', label: '水表' },
      { kind: 'camera', label: '攝影機' },
      { kind: 'intercom', label: '對講機' },
      { kind: 'ats', label: 'ATS' },
    ],
  },
  {
    name: '量測',
    icons: [
      { kind: 'temperature', label: '溫度' },
      { kind: 'voltage', label: '電壓' },
      { kind: 'power', label: '電力' },
      { kind: 'waterLevel', label: '水位' },
      { kind: 'oilLevel', label: '油位' },
    ],
  },
];

export const iconSections = [
  {
    name: '雙狀態圖示',
    hint: '依點位的值切換外觀，左為 0、右為 1。',
    groups: binaryGroups,
  },
  {
    name: '單純圖示',
    hint: '外觀不隨 0、1 改變。',
    groups: plainGroups,
  },
];

const allIcons = iconSections.flatMap(({ groups }) =>
  groups.flatMap(({ icons }) => icons),
);

export const iconLabel = (kind: IconKind) =>
  allIcons.find((item) => item.kind === kind)?.label ?? kind;

/** 新增設備時依子系統帶入的預設圖示。 */
const subsystemIcons: Record<string, IconKind> = {
  hvac: 'acSwitch',
  ventilation: 'fan',
  water: 'pump',
  power: 'meter',
  energy: 'meter',
  lighting: 'light',
  fire: 'alarmHorn',
  elevator: 'elevator',
  surveillance: 'camera',
  access: 'door',
  intercom: 'intercom',
  safety: 'carbonMonoxide',
  parking: 'shutter',
};

export const defaultEquipmentIcon = (subsystemId: string): IconKind =>
  subsystemIcons[subsystemId] ?? 'normal';

/** 設備的預設圖示：水表另有圖示，其他依子系統。 */
export const equipmentIconFor = (
  subsystemId: string,
  meterKind?: 'water' | 'electric',
): IconKind =>
  meterKind === 'water' ? 'waterMeter' : defaultEquipmentIcon(subsystemId);

/** 未指定點位圖示時，數位與代碼點位用通用狀態，數值點位用電表。 */
export const defaultPointIcon = (kind: Decoding['kind']): IconKind =>
  kind === 'number' || kind === 'analog' ? 'meter' : 'normal';

export type IconLook = { readonly kind: IconKind; readonly state: IconState };
type BinaryIcon = {
  /** 值為 0、1 時的外觀；未指定 kind 時沿用原圖示 */
  readonly states: readonly [IconState, IconState];
  readonly kinds?: readonly [IconKind, IconKind];
  /** 選擇圖示時帶入的顯示文字 [值為 0, 值為 1] */
  readonly texts: readonly [string, string];
};

const running: BinaryIcon = {
  states: ['stopped', 'running'],
  texts: ['停止', '運轉'],
};
const lamp: BinaryIcon = { states: ['off', 'on'], texts: ['關燈', '開燈'] };
const openClose = (closed: IconKind, opened: IconKind): BinaryIcon => ({
  states: ['off', 'on'],
  kinds: [closed, opened],
  texts: ['關閉', '開啟'],
});
const detector = (text: string): BinaryIcon => ({
  states: ['off', 'fault'],
  texts: ['正常', text],
});

const binaryIcons: Partial<Record<IconKind, BinaryIcon>> = {
  fan: running,
  pump: running,
  acSwitch: running,
  generator: running,
  elevator: running,
  elevatorUp: { states: ['off', 'going-up'], texts: ['—', '上行'] },
  elevatorDown: { states: ['off', 'going-down'], texts: ['—', '下行'] },
  alarmHorn: { states: ['stopped', 'sounding'], texts: ['停止', '鳴響'] },
  light: lamp,
  areaLight: lamp,
  pointLight: lamp,
  switch: { states: ['off', 'on'], texts: ['關閉', '開啟'] },
  breaker: { states: ['off', 'on'], texts: ['跳脫', '投入'] },
  door: openClose('doorClosed', 'door'),
  window: openClose('window', 'windowOpen'),
  shutter: openClose('shutter', 'shutterOpen'),
  fault: detector('故障'),
  sos: detector('求救'),
  pushButton: detector('觸發'),
  infrared: detector('偵測'),
  glassBreak: detector('破碎'),
  carbonMonoxide: detector('超標'),
  gasLeak: detector('洩漏'),
  waterLeak: detector('漏水'),
  flood: { states: ['off', 'flood-detected'], texts: ['正常', '淹水'] },
  filter: detector('阻塞'),
};

/** 雙狀態圖示在值為 0 或 1 時的外觀；單純圖示為 undefined。 */
export function binaryLook(kind: IconKind, on: boolean): IconLook | undefined {
  const icon = binaryIcons[kind];
  const index = on ? 1 : 0;
  return (
    icon && { kind: icon.kinds?.[index] ?? kind, state: icon.states[index] }
  );
}

export const iconStateTexts = (kind: IconKind) => binaryIcons[kind]?.texts;

/** 雙狀態圖示某一外觀的名稱，例如風機的「停止」「運轉」；找不到時為「外觀 0／1」。 */
export function lookLabel(kind: IconKind, state: IconState): string {
  const entry = Object.entries(binaryIcons).find(
    ([base, icon]) =>
      icon.states.includes(state) &&
      (base === kind || icon.kinds?.includes(kind)),
  );
  if (!entry) return '';
  const [, icon] = entry;
  const index = icon.states.indexOf(state);
  return icon.texts[index] || `外觀 ${index}`;
}

const genericTexts = new Set(['|', '關|開', '未觸發|觸發']);

/**
 * 更換點位圖示時要帶入的顯示文字：目前文字為一般文字或上一個圖示帶入的文字時，
 * 改為新圖示的文字；工程人員自訂過的文字不變。
 */
export function textsForIcon(
  next: IconKind | undefined,
  prev: IconKind | undefined,
  offText: string,
  onText: string,
): { offText?: string; onText?: string } {
  const texts = next && iconStateTexts(next);
  if (!texts) return {};
  const current = `${offText}|${onText}`;
  const prevTexts = prev && iconStateTexts(prev);
  const replaceable =
    genericTexts.has(current) ||
    (prevTexts !== undefined && current === prevTexts.join('|'));
  return replaceable ? { offText: texts[0], onText: texts[1] } : {};
}

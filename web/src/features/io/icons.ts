import type { IconKind } from '../../shared/floor-plan/types';
import type { Decode } from './io';

export type IconOption = { kind: IconKind; label: string };

/** 可選用的設備與點位圖示，依用途分組。 */
export const iconGroups: { name: string; icons: IconOption[] }[] = [
  {
    name: '設備',
    icons: [
      { kind: 'fan', label: '風機' },
      { kind: 'pump', label: '泵浦' },
      { kind: 'acSwitch', label: '空調' },
      { kind: 'generator', label: '發電機' },
      { kind: 'elevator', label: '電梯' },
      { kind: 'light', label: '照明' },
      { kind: 'areaLight', label: '區域照明' },
      { kind: 'pointLight', label: '燈具' },
      { kind: 'breaker', label: '斷路器' },
      { kind: 'switch', label: '開關' },
      { kind: 'ats', label: 'ATS' },
      { kind: 'meter', label: '電表' },
      { kind: 'waterMeter', label: '水表' },
      { kind: 'camera', label: '攝影機' },
      { kind: 'intercom', label: '對講機' },
      { kind: 'alarmHorn', label: '警報器' },
      { kind: 'door', label: '門' },
      { kind: 'shutter', label: '鐵捲門' },
      { kind: 'window', label: '窗' },
      { kind: 'filter', label: '濾網' },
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
      { kind: 'carbonMonoxide', label: '一氧化碳' },
      { kind: 'gasLeak', label: '瓦斯' },
      { kind: 'waterLeak', label: '漏水' },
      { kind: 'flood', label: '淹水' },
    ],
  },
  {
    name: '狀態',
    icons: [
      { kind: 'normal', label: '通用狀態' },
      { kind: 'fault', label: '故障' },
      { kind: 'sos', label: '緊急求救' },
      { kind: 'pushButton', label: '押扣' },
      { kind: 'infrared', label: '紅外線' },
      { kind: 'glassBreak', label: '玻璃破碎' },
    ],
  },
];

const allIcons = iconGroups.flatMap((group) => group.icons);

export const iconLabel = (kind: IconKind) =>
  allIcons.find((item) => item.kind === kind)?.label ?? kind;

/** 新增設備時依子系統帶入的預設圖示。 */
const subsystemIcons: Record<string, IconKind> = {
  hvac: 'acSwitch',
  ventilation: 'fan',
  water: 'pump',
  power: 'meter',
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

/** 未指定點位圖示時，數位與代碼點位用通用狀態，數值點位用電表。 */
export const defaultPointIcon = (kind: Decode['kind']): IconKind =>
  kind === 'number' || kind === 'analog' ? 'meter' : 'normal';

/** 有開、關兩種外觀的圖示 [關閉, 開啟]：邏輯值 0 顯示關閉、1 顯示開啟。 */
const openCloseIcons: Partial<Record<IconKind, [IconKind, IconKind]>> = {
  door: ['doorClosed', 'door'],
  window: ['window', 'windowOpen'],
  shutter: ['shutter', 'shutterOpen'],
};

/** 依數位值取得實際顯示的圖示；值未知（例如離線）時維持原圖示。 */
export function stateIcon(kind: IconKind, on: boolean | undefined): IconKind {
  const pair = openCloseIcons[kind];
  if (!pair || on === undefined) return kind;
  return on ? pair[1] : pair[0];
}

/** 選擇點位圖示時帶入的顯示文字 [值為 0, 值為 1]。 */
const iconTexts: Partial<Record<IconKind, [string, string]>> = {
  door: ['關閉', '開啟'],
  window: ['關閉', '開啟'],
  shutter: ['關閉', '開啟'],
  fan: ['停止', '運轉'],
  pump: ['停止', '運轉'],
  acSwitch: ['停止', '運轉'],
  generator: ['停止', '運轉'],
  elevator: ['停止', '運轉'],
  light: ['關燈', '開燈'],
  areaLight: ['關燈', '開燈'],
  pointLight: ['關燈', '開燈'],
  switch: ['關閉', '開啟'],
  breaker: ['跳脫', '投入'],
  alarmHorn: ['停止', '鳴響'],
  fault: ['正常', '故障'],
  sos: ['正常', '求救'],
  pushButton: ['正常', '觸發'],
  infrared: ['正常', '偵測'],
  glassBreak: ['正常', '破碎'],
  waterLeak: ['正常', '漏水'],
  flood: ['正常', '淹水'],
  gasLeak: ['正常', '洩漏'],
  carbonMonoxide: ['正常', '超標'],
  filter: ['正常', '阻塞'],
};

export const iconStateTexts = (kind: IconKind) => iconTexts[kind];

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
  const texts = next && iconTexts[next];
  if (!texts) return {};
  const current = `${offText}|${onText}`;
  const prevTexts = prev && iconTexts[prev];
  const replaceable =
    genericTexts.has(current) ||
    (prevTexts !== undefined && current === prevTexts.join('|'));
  return replaceable ? { offText: texts[0], onText: texts[1] } : {};
}

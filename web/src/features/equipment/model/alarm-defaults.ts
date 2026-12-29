import { multiStates } from './point-decoding';
import { type AlarmLevel, type Equipment, type Point } from './equipment';

/** 點位名稱中可直接作為觸發狀態的警報用語（較長者優先比對）。 */
const alarmWords = [
  '高水位',
  '低水位',
  '漏水',
  '火警',
  '跳脫',
  '過載',
  '故障',
  '異常',
  '斷線',
  '停電',
  '警報',
];

/** 各子系統設備的觸發狀態預設。 */
const subsystemAlarmWord: Record<string, string> = {
  fire: '火警',
  power: '跳脫',
  hvac: '故障',
  ventilation: '故障',
  elevator: '故障',
  water: '異常',
  safety: '異常',
  access: '異常',
  parking: '異常',
  surveillance: '異常',
  intercom: '異常',
};

/** 開啟警報時的狀態文字預設 [值為 0, 值為 1]：點位名稱的警報用語 → 設備子系統 → 未觸發／觸發。 */
export function alarmStateTexts(
  pointName: string,
  subsystemId: string,
): [string, string] {
  const word =
    alarmWords.find((item) => pointName.includes(item)) ??
    subsystemAlarmWord[subsystemId];
  return word ? ['正常', word] : ['未觸發', '觸發'];
}

/** 警報條件對應的狀態名稱。 */
function alarmStateName(point: Point) {
  const { alarm, decode } = point;
  if (alarm.condition === 'on') return point.onText || '1';
  if (alarm.condition === 'off') return point.offText || '0';
  if (alarm.condition === 'code')
    return decode.kind === 'codeMap'
      ? (decode.codes.find((row) => row.code === alarm.threshold)?.text ??
          `代碼 ${alarm.threshold}`)
      : `代碼 ${alarm.threshold}`;
  return `${alarm.condition === 'low' ? '低於' : '高於'}${alarm.threshold}${point.unit}`;
}

/** 點位所屬設備的位置與名稱。 */
export type PlaceInfo = {
  floor: string;
  subsystemId: string;
  equipmentName: string;
};
type Place = (equipmentId: string) => PlaceInfo;

/** 設備在警報文字中使用的位置與名稱；pageName 由呼叫端提供案場的頁面名稱。 */
export const equipmentPlace = (
  equipment: Equipment | undefined,
  pageName: (pageId: string) => string,
): PlaceInfo => ({
  floor: pageName(equipment?.pageId ?? ''),
  subsystemId: equipment?.subsystemId ?? '',
  equipmentName: equipment?.name ?? '',
});

/** applyAlarmDefaults 用的查詢：依設備代號取得位置與名稱。 */
export const placesIn =
  (
    equipment: readonly Equipment[],
    pageName: (pageId: string) => string,
  ): Place =>
  (equipmentId) =>
    equipmentPlace(
      equipment.find(({ id }) => id === equipmentId),
      pageName,
    );

/** 以「-」連接警報文字各段；沒有頁面的設備（能源管理）略過頁面。 */
const alarmText = (
  level: string,
  floor: string,
  equipmentName: string,
  state: string,
) =>
  [level, floor, equipmentName || '未命名設備', state]
    .filter(Boolean)
    .join('-');

/** 警報文字預設：等級-頁面-設備名稱-狀態（狀態為觸發時卡片顯示的值）。 */
export function defaultAlarmText(
  point: Point,
  { floor, equipmentName }: Pick<PlaceInfo, 'floor' | 'equipmentName'>,
) {
  return alarmText(
    point.alarm.level,
    floor,
    equipmentName,
    alarmStateName(point),
  );
}

/** 多狀態點位各警報狀態的警報文字：等級-頁面-設備名稱-狀態。 */
export function stateAlarmTexts(
  point: Point,
  { floor, equipmentName }: Pick<PlaceInfo, 'floor' | 'equipmentName'>,
): { code: string; level: AlarmLevel; text: string }[] {
  return (multiStates(point) ?? []).flatMap(({ code, level, text }) =>
    level
      ? [
          {
            code,
            level,
            text: alarmText(level, floor, equipmentName, text),
          },
        ]
      : [],
  );
}

const isBit = (point: Point) =>
  point.decode.kind === 'bit' || point.decode.kind === 'registerBit';
const genericTexts = new Set(['', '關|開', '未觸發|觸發']);

/** 開啟警報時預設提供警報開關的點位圖示（安全偵測器）。 */
const armedByDefault = new Set(['infrared', 'glassBreak']);

/**
 * 點位設定變更後套用警報預設：
 * - 紅外線、玻璃破碎開啟警報時預設提供警報開關；工程人員取消過（false）的不再勾選。
 * - 開啟警報時，數位點位若仍是一般的開／關文字，改為依設備的狀態文字。
 * - 警報文字為空或仍是預設值時，隨所屬設備（頁面、名稱）、狀態與等級更新；自訂文字不動。
 */
export function applyAlarmDefaults(
  prev: Point,
  next: Point,
  place: Place,
): Point {
  // 多狀態點位的警報文字依各狀態產生（stateAlarmTexts），不保存單一文字
  if (!next.alarm.enabled || multiStates(next)) return next;
  let result = next;
  if (
    next.alarm.armingSwitch === undefined &&
    next.icon &&
    armedByDefault.has(next.icon)
  )
    result = { ...result, alarm: { ...result.alarm, armingSwitch: true } };
  const at = place(next.equipmentId);
  if (
    !prev.alarm.enabled &&
    isBit(next) &&
    genericTexts.has(`${next.offText}|${next.onText}`)
  ) {
    const [offText, onText] = alarmStateTexts(next.pointName, at.subsystemId);
    result = { ...result, offText, onText };
  }
  const prevDefault = defaultAlarmText(prev, place(prev.equipmentId));
  if (prev.alarm.text === '' || prev.alarm.text === prevDefault)
    result = {
      ...result,
      alarm: { ...result.alarm, text: defaultAlarmText(result, at) },
    };
  return result;
}

/** 設備改名或換頁面後，更新其點位中仍為預設值的警報文字。 */
export function refreshAlarmTexts(
  points: readonly Point[],
  before: PlaceInfo,
  after: PlaceInfo,
): Point[] {
  return points.map((point) =>
    point.alarm.enabled && point.alarm.text === defaultAlarmText(point, before)
      ? {
          ...point,
          alarm: { ...point.alarm, text: defaultAlarmText(point, after) },
        }
      : point,
  );
}

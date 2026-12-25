import { isFloat } from '@/features/communication';
import { logicalBit, multiStates, onOffCodes, type Point } from './equipment';
import type { ArmingState } from './arming';

/** 逐點位的模擬值：數位為 0／1（邏輯值），數值與無代碼的位元欄位為數字，多狀態點位為代碼字串。 */
export type SimEntry = {
  value?: number | string;
  offline?: boolean;
  /** 點位警報開關的狀態；未設定時為開啟 */
  armed?: boolean;
};
export type Simulation = Readonly<Record<string, SimEntry>>;

export const isBinary = (point: Point) =>
  point.decode.kind === 'bit' || point.decode.kind === 'registerBit';

/** 只有兩種狀態的點位：數位，或剛好兩個代碼（代碼表中選定哪個是開），例如 0=關機、1=開機。 */
export const hasOnOff = (point: Point) =>
  isBinary(point) ||
  (point.decode.kind === 'codeMap' && point.decode.codes.length === 2);

/** 兩種狀態的點位是否為開。 */
export const isOnValue = (point: Point, value: number | string) =>
  point.decode.kind === 'codeMap'
    ? String(value) === onOffCodes(point.decode.codes)?.on.code
    : Number(value) === 1;

/** 實際讀值（預覽版為示範資料，正式版取自點位最新樣本）。 */
export type LiveReadings = Readonly<Record<string, number | string>>;

/** 此點位是否有模擬值或模擬離線。 */
export const isSimulated = (point: Point, sim: Simulation) =>
  sim[point.id] !== undefined;

/** 點位的實際讀值；數值點位可取自起始位址的示範讀值，新綁定的點位也有數值可看。 */
export const liveValue = (point: Point, live: LiveReadings) =>
  live[point.id] ??
  (point.decode.kind === 'number' ? live[point.addressId] : undefined);

/** 有模擬值時用模擬值，否則用實際讀值；都沒有時數位與數值為 0、代碼取第一項。 */
export function simValue(
  point: Point,
  sim: Simulation,
  live: LiveReadings = {},
): number | string {
  const simulated = sim[point.id]?.value;
  if (simulated !== undefined) return simulated;
  // 實際讀值為原始值（預覽缺少讀值時以 0 代替）；訊號反向的數位點位換算為邏輯值
  const { decode } = point;
  if (decode.kind === 'bit' || decode.kind === 'registerBit')
    return logicalBit(Number(live[point.id] ?? 0) === 1 ? 1 : 0, decode.invert);
  const value = liveValue(point, live);
  if (value !== undefined) return value;
  // 多位元組合：沒有讀值時視為各位元皆 0
  if (decode.kind === 'bitCombo')
    return '0'.repeat(decode.otherAddressIds.length + 1);
  if (decode.kind === 'codeMap') return decode.codes[0]?.code ?? '';
  if (decode.kind === 'bitField') return decode.codes[0]?.code ?? 0;
  return 0;
}

/** 點位的警報開關是否開啟；沒有警報開關的點位一律視為開啟。 */
export function isArmed(
  point: Point,
  sim: Simulation,
  states: Readonly<Record<string, ArmingState>> = {},
): boolean {
  if (!point.alarm.armingSwitch) return true;
  return (sim[point.id]?.armed ?? states[point.id]?.armed) !== false;
}

/** 依點位的警報條件判斷模擬值是否觸發警報；警報開關關閉（armed＝false）時不觸發。 */
export function isAlarm(
  point: Point,
  value: number | string,
  armed = true,
): boolean {
  const { alarm } = point;
  if (!alarm.enabled || !armed) return false;
  // 多狀態點位：讀值為設定了警報等級的代碼時觸發
  const states = multiStates(point);
  if (states)
    return (
      states.find((row) => row.code === String(value))?.level !== undefined
    );
  switch (alarm.condition) {
    case 'on':
      return Number(value) === 1;
    case 'off':
      return Number(value) === 0;
    case 'high':
      return alarm.threshold !== '' && Number(value) > Number(alarm.threshold);
    case 'low':
      return alarm.threshold !== '' && Number(value) < Number(alarm.threshold);
    case 'code':
      return alarm.threshold !== '' && String(value) === alarm.threshold;
  }
}

/** 多位元組合讀到代碼表沒有的組合。 */
export const isUndefinedCombo = (point: Point, value: number | string) =>
  point.decode.kind === 'bitCombo' &&
  !point.decode.states.some(({ code }) => code === String(value));

/** 只看小數位無法得知有幾位小數時（浮點數、倍率帶小數、換算取自位址）至少顯示的位數 */
const fractionDigits = 2;

/** 顯示幾位小數：小數位是換算用的設定，浮點數填 0 時不能因此把小數捨去。 */
function shownDigits({ decode }: Point): number {
  if (decode.kind === 'analog') return decode.decimals;
  if (decode.kind !== 'number') return 0;
  const fractional =
    isFloat(decode.format) ||
    decode.multiplierSource !== undefined ||
    decode.decimalsSource !== undefined ||
    !Number.isInteger(decode.multiplier);
  return fractional
    ? Math.max(fractionDigits, decode.decimals)
    : decode.decimals;
}

/** 卡片上顯示的文字：數位用狀態文字，數值加單位，代碼用對照文字。 */
export function displayValue(point: Point, value: number | string): string {
  if (isBinary(point)) {
    const on = Number(value) === 1;
    return (on ? point.onText : point.offText) || (on ? '1' : '0');
  }
  if (isUndefinedCombo(point, value)) return `${value} 不可判定`;
  const states = multiStates(point);
  if (states)
    return (
      states.find((row) => row.code === String(value))?.text || String(value)
    );
  const number = Number(value);
  const text = Number.isFinite(number)
    ? number.toFixed(Math.max(0, Math.min(shownDigits(point), 6)))
    : '—';
  return `${text} ${point.unit}`.trim();
}

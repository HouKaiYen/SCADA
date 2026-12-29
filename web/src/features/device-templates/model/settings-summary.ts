import {
  alarmSummary,
  bitRange,
  decodeSummary,
  emptyAlarm,
  multiStates,
  recordingText,
  type Decoding,
  type Point,
} from '@/features/equipment';
import type { TemplatePoint } from './device-template';
import { templateDecode } from './template-decode';
import { comboIds, parsePlace, sourceIds } from './template-settings';

/** 型別欄的說明：帶入的位元、代碼等解碼方式不在點位表修改。 */
export function decodeLabel(decode: Decoding): string {
  const range = bitRange(decode);
  if (range) return `位元 ${[...new Set(range)].join('–')}`;
  return decode.kind === 'codeMap'
    ? '代碼對照'
    : decode.kind === 'bitCombo'
      ? '位元組合'
      : '位元';
}

function decodeText(decode: Decoding) {
  if (decode.kind === 'bit') return decode.invert ? '訊號反向' : '';
  if (decode.kind === 'analog') return '';
  if (
    decode.kind === 'number' &&
    decode.multiplier === 1 &&
    decode.invalidValue === undefined &&
    sourceIds(decode).length === 0
  )
    return '';
  const addresses = [...comboIds(decode), ...sourceIds(decode)].flatMap(
    (id) => {
      const place = parsePlace(id);
      return place ? [{ ...place, id, moduleId: '', note: '' }] : [];
    },
  );
  return decodeSummary(decode, {
    modules: [],
    addresses,
    equipment: [],
    points: [],
  });
}

/** 點位由現有設備帶入的其他設定，一行說明；沒有時為空白。 */
export function settingsSummary(
  point: TemplatePoint,
  points: readonly TemplatePoint[],
): string {
  const { settings } = point;
  if (!settings) return '';
  const { offText, onText, history, feedback, alarm = emptyAlarm } = settings;
  const decode = templateDecode(point);
  const full: Point = {
    id: '',
    addressId: '',
    equipmentId: '',
    pointName: point.name,
    writable: point.writable === true,
    unit: point.unit,
    decode,
    offText,
    onText,
    alarm: { ...alarm, text: alarm.text || '文字依新設備產生' },
  };
  const states = multiStates(full);
  const feedbackName =
    feedback === undefined ? undefined : points[feedback]?.name;
  return [
    decodeText(decode),
    states
      ? states.map(({ code, text }) => `${code}＝${text}`).join('、')
      : offText || onText
        ? `狀態 ${offText}／${onText}`
        : '',
    alarm.enabled && `警報 ${alarmSummary(full)}`,
    history && `歷史儲存 ${recordingText(history, point.unit)}`,
    settings.run && '運轉狀態點位',
    feedbackName && `實際值 ${feedbackName}`,
    settings.pulse && '只送出開',
    settings.icon && '自選圖示',
  ]
    .filter(Boolean)
    .join('；');
}

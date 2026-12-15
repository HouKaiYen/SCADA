import {
  applyAlarmDefaults,
  defaultAlarmText,
  stateAlarmTexts,
  type PlaceInfo,
} from '@/features/io/alarm-defaults';
import { withStates } from '@/features/io/StateFields';
import {
  multiStates,
  type AlarmLevel,
  type Equipment,
  type IoData,
  type IoPoint,
} from '@/features/io/io';

export const alarmLevels: readonly AlarmLevel[] = ['重大', '一般', '提示'];

/** 一則可能發生的警報；多狀態點位的每個警報狀態各一則。 */
export type AlarmRow = {
  /** 點位 id，多狀態點位再加上代碼 */
  readonly key: string;
  readonly point: IoPoint;
  readonly code?: string;
  readonly equipment: Equipment;
  /** 觸發條件，例如「低於 20%」 */
  readonly condition: string;
  /** 未設定警報時為 undefined */
  readonly level?: AlarmLevel;
  readonly text: string;
  /** 設定不完整，警報不會發生 */
  readonly problem?: string;
};

type Place = (equipmentId: string) => PlaceInfo;

function conditionText({ alarm, onText, offText, unit }: IoPoint) {
  if (alarm.condition === 'on') return onText || '值為 1';
  if (alarm.condition === 'off') return offText || '值為 0';
  return `${alarm.condition === 'low' ? '低於' : '高於'} ${alarm.threshold}${unit}`;
}

function pointRows(
  point: IoPoint,
  equipment: Equipment,
  place: PlaceInfo,
): AlarmRow[] {
  const base = { key: point.id, point, equipment, condition: '', text: '' };
  if (!point.alarm.enabled) return [base];
  if (multiStates(point)) {
    const states = stateAlarmTexts(point, place);
    return states.length
      ? states.map(({ code, level, text }) => ({
          ...base,
          key: JSON.stringify([point.id, code]),
          code,
          level,
          text,
          condition:
            multiStates(point)?.find((state) => state.code === code)?.text ||
            `代碼 ${code}`,
        }))
      : [{ ...base, problem: '未選擇要警報的狀態' }];
  }
  const { condition, level, text, threshold } = point.alarm;
  const incomplete =
    (condition === 'high' || condition === 'low') &&
    (threshold.trim() === '' || !Number.isFinite(Number(threshold)));
  return [
    {
      ...base,
      level,
      text: text || defaultAlarmText(point, place),
      condition: incomplete ? '' : conditionText(point),
      problem: incomplete ? '未填寫門檻' : undefined,
    },
  ];
}

/** 所有唯讀點位的警報，含尚未設定警報的點位；依設備清單排列。 */
export const alarmRows = (data: IoData, place: Place): AlarmRow[] =>
  data.equipment.flatMap((equipment) =>
    data.points
      .filter((point) => point.equipmentId === equipment.id)
      .filter((point) => !point.writable || point.alarm.enabled)
      .flatMap((point) => pointRows(point, equipment, place(equipment.id))),
  );

/** 變更選取警報的等級；仍為預設的警報文字跟著更新。 */
export function setAlarmLevel(
  data: IoData,
  rows: readonly AlarmRow[],
  level: AlarmLevel,
  place: Place,
): IoData {
  return {
    ...data,
    points: data.points.map((point) => {
      const picked = rows.filter(
        (row) => row.point.id === point.id && row.level,
      );
      if (!picked.length) return point;
      const states = multiStates(point);
      if (states)
        return {
          ...point,
          decode: withStates(
            point.decode,
            states.map((state) =>
              picked.some(({ code }) => code === state.code)
                ? { ...state, level }
                : state,
            ),
          ),
        };
      return applyAlarmDefaults(
        point,
        { ...point, alarm: { ...point.alarm, level } },
        place,
      );
    }),
  };
}

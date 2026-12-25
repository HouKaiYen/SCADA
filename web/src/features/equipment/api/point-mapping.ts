import { alarmTargetBody, alarmTargetOf } from './alarm-target-body';
import type { RegisterFormat } from '@/features/communication';
import type { IconKind, IconState } from '@/shared/floor-plan';
import type { CodeRadix } from '../model/code-radix';
import {
  emptyAlarm,
  type Alarm,
  type AlarmCondition,
  multiStates,
  type AlarmLevel,
  type CodeState,
  type Decoding,
  type ColorTempConfig,
  type LightingConfig,
  type Point,
} from '../model/equipment';

/** 前端點位與伺服器 `PUT /api/equipment/{id}/points` 內容的互相轉換。 */
type Body = Record<string, unknown>;

const levelNumber: Record<AlarmLevel, number> = {
  重大: 1,
  一般: 3,
  提示: 5,
};
const levelName = (value: unknown): AlarmLevel | undefined =>
  value === 1
    ? '重大'
    : value === 3
      ? '一般'
      : value === 5
        ? '提示'
        : undefined;

const conditionToServer: Record<AlarmCondition, string> = {
  on: 'on',
  off: 'off',
  high: 'above',
  low: 'below',
  code: 'code',
};
const conditionFromServer: Record<string, AlarmCondition> = {
  on: 'on',
  off: 'off',
  above: 'high',
  below: 'low',
  code: 'code',
};

const record = (value: unknown): Body =>
  typeof value === 'object' && value !== null ? (value as Body) : {};
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

function stateBody(state: CodeState) {
  return {
    code: Number(state.code),
    text: state.text,
    level: state.level ? levelNumber[state.level] : null,
    icon: state.icon ?? null,
    iconState: state.iconState ?? null,
    isOn: state.on === true,
  };
}

function statesOf(value: unknown): CodeState[] {
  return list(value).map((item) => {
    const state = record(item);
    const level = levelName(state.level);
    return {
      code: String(state.code),
      text: String(state.text),
      ...(level && { level }),
      ...(typeof state.icon === 'string' && { icon: state.icon as IconKind }),
      ...(typeof state.iconState === 'string' && {
        iconState: state.iconState as IconState,
      }),
      ...(state.isOn === true && { on: true }),
    };
  });
}

/** 伺服器的組合代碼數值與畫面的組合位元字串（位元 1 在前）。 */
export const comboCodeOf = (code: number, width: number) =>
  code.toString(2).padStart(width, '0');

/** 解碼方式與狀態對照。 */
function decodeBody(decode: Decoding) {
  switch (decode.kind) {
    case 'bit':
      return { decode: { mode: 'direct', invert: decode.invert === true } };
    case 'registerBit':
      return {
        decode: {
          mode: 'registerBit',
          bit: decode.bit,
          invert: decode.invert === true,
        },
      };
    case 'number':
      return {
        decode: {
          mode: 'registers',
          format: decode.format,
          lowWordFirst: decode.lowWordFirst,
          swapBytes: decode.swapBytes,
          decimalPlaces: decode.decimals,
          decimalPlacesSourceId: decode.decimalsSource ?? null,
          multiplier: decode.multiplier,
          multiplierSourceId: decode.multiplierSource ?? null,
          multiplierIsPower: decode.multiplierPower === true,
          invalidRaw: decode.invalidValue ?? null,
        },
      };
    case 'codeMap':
      return {
        decode: { mode: 'codeMap' },
        states: decode.codes.map(stateBody),
        codeRadix: decode.codeRadix,
      };
    case 'bitField':
      return {
        decode: {
          mode: 'bitField',
          bit: decode.startBit,
          bitCount: decode.length,
        },
        states: decode.codes.map(stateBody),
        codeRadix: decode.codeRadix,
      };
    case 'bitCombo':
      return {
        decode: {
          mode: 'bitCombo',
          additionalAddressIds: [...decode.otherAddressIds],
        },
        states: decode.states.map((state) => ({
          ...stateBody(state),
          code: parseInt(state.code, 2),
        })),
      };
    case 'analog':
      return { decode: { mode: 'analog', decimalPlaces: decode.decimals } };
  }
}

function alarmBody(point: Point) {
  const { alarm } = point;
  if (!alarm.enabled) return null;
  return {
    enabled: true,
    condition: conditionToServer[alarm.condition],
    threshold:
      alarm.condition === 'high' || alarm.condition === 'low'
        ? Number(alarm.threshold)
        : null,
    // 多狀態點位沒有單一警報文字：留白由伺服器依各狀態產生
    text: multiStates(point) ? '' : alarm.text,
    level: levelNumber[alarm.level],
    armingSwitch: alarm.armingSwitch === true,
  };
}

/** 送給伺服器的點位內容。 */
export function toPointBody(point: Point): Body {
  const decoded = decodeBody(point.decode);
  return {
    id: point.id,
    name: point.pointName,
    addressId: point.addressId,
    decode: decoded.decode,
    icon: point.icon ?? null,
    offText: point.offText,
    onText: point.onText,
    unit: point.unit,
    writable: point.writable,
    pulse: point.pulse === true,
    feedbackPointId: point.feedbackPointId ?? null,
    codeRadix: decoded.codeRadix ?? null,
    history: point.history
      ? {
          periodSec: point.history.periodSec ?? null,
          changeBy: point.history.changeBy ?? null,
        }
      : null,
    states: decoded.states ?? [],
    alarm: alarmBody(point),
    alarmTarget: alarmTargetBody(point.alarmTarget),
  };
}

function decodeOf(
  body: Body,
  states: CodeState[],
  radix: CodeRadix | undefined,
): Decoding {
  const decode = record(body.decode);
  switch (decode.mode) {
    case 'registerBit':
      return {
        kind: 'registerBit',
        bit: Number(decode.bit),
        ...(decode.invert === true && { invert: true }),
      };
    case 'registers':
      return {
        kind: 'number',
        format: String(decode.format) as RegisterFormat,
        lowWordFirst: decode.lowWordFirst === true,
        swapBytes: decode.swapBytes === true,
        decimals: Number(decode.decimalPlaces ?? 0),
        multiplier: Number(decode.multiplier ?? 1),
        ...(typeof decode.decimalPlacesSourceId === 'string' && {
          decimalsSource: decode.decimalPlacesSourceId,
        }),
        ...(typeof decode.multiplierSourceId === 'string' && {
          multiplierSource: decode.multiplierSourceId,
        }),
        ...(decode.multiplierIsPower === true && { multiplierPower: true }),
        ...(typeof decode.invalidRaw === 'number' && {
          invalidValue: decode.invalidRaw,
        }),
      };
    case 'analog':
      return { kind: 'analog', decimals: Number(decode.decimalPlaces ?? 0) };
    case 'codeMap':
      return {
        kind: 'codeMap',
        codes: states,
        ...(radix && { codeRadix: radix }),
      };
    case 'bitField':
      return {
        kind: 'bitField',
        startBit: Number(decode.bit),
        length: Number(decode.bitCount),
        codes: states,
        ...(radix && { codeRadix: radix }),
      };
    case 'bitCombo': {
      // 監控畫面沒有位元位址，只有位元數
      const ids = list(decode.additionalAddressIds).map(String);
      const otherAddressIds = ids.length
        ? ids
        : Array<string>(Number(decode.bitCount ?? 2) - 1).fill('');
      return {
        kind: 'bitCombo',
        otherAddressIds,
        states: states.map((state) => ({
          ...state,
          code: comboCodeOf(Number(state.code), otherAddressIds.length + 1),
        })),
      };
    }
    default:
      return { kind: 'bit', ...(decode.invert === true && { invert: true }) };
  }
}

function alarmOf(value: unknown): Alarm {
  const alarm = record(value);
  if (alarm.enabled !== true) return emptyAlarm;
  return {
    enabled: true,
    condition: conditionFromServer[String(alarm.condition)] ?? 'on',
    threshold:
      typeof alarm.threshold === 'number' ? String(alarm.threshold) : '',
    text: String(alarm.text ?? ''),
    level: levelName(alarm.level) ?? '一般',
    ...(alarm.armingSwitch === true && { armingSwitch: true }),
  };
}

/** 伺服器回傳的點位換成前端的點位；只含伺服器保存的欄位，其餘由呼叫端併入。 */
export function fromPointBody(value: unknown, equipmentId: string): Point {
  const body = record(value);
  const history = record(body.history);
  const radix = body.codeRadix === 16 ? 16 : undefined;
  const states = statesOf(body.states);
  const decode = decodeOf(body, states, radix);
  return {
    id: String(body.id),
    addressId: String(body.addressId),
    equipmentId,
    pointName: String(body.name),
    ...(typeof body.icon === 'string' && { icon: body.icon as IconKind }),
    writable: body.writable === true,
    ...(body.pulse === true && { pulse: true }),
    ...(typeof body.feedbackPointId === 'string' && {
      feedbackPointId: body.feedbackPointId,
    }),
    decode,
    offText: String(body.offText ?? ''),
    onText: String(body.onText ?? ''),
    unit: String(body.unit ?? ''),
    alarm: alarmOf(body.alarm),
    ...(alarmTargetOf(body.alarmTarget) && {
      alarmTarget: alarmTargetOf(body.alarmTarget),
    }),
    ...(Object.keys(history).length > 0 && {
      history: {
        ...(typeof history.periodSec === 'number' && {
          periodSec: history.periodSec,
        }),
        ...(typeof history.changeBy === 'number' && {
          changeBy: history.changeBy,
        }),
      },
    }),
  };
}

function colorTempFromBody(value: unknown): ColorTempConfig | undefined {
  const body = record(value);
  const pointId = typeof body.pointId === 'string' ? body.pointId : '';
  if (body.mode === 'stepless')
    return {
      mode: 'stepless',
      pointId,
      min: Number(body.min),
      max: Number(body.max),
      kelvinMin: Number(body.kelvinMin),
      kelvinMax: Number(body.kelvinMax),
    };
  if (body.mode === 'steps')
    return {
      mode: 'steps',
      pointId,
      steps: list(body.steps).map((item) => {
        const step = record(item);
        return {
          value: Number(step.value),
          text: String(step.name ?? ''),
          kelvin: Number(step.kelvin),
        };
      }),
    };
  return undefined;
}

function colorTempToBody(config: ColorTempConfig | undefined) {
  if (!config) return null;
  const { pointId, ...rest } = config;
  return {
    pointId: pointId || null,
    ...(rest.mode === 'stepless'
      ? rest
      : {
          mode: rest.mode,
          steps: rest.steps.map(({ text, value, kelvin }) => ({
            name: text,
            value,
            kelvin,
          })),
        }),
  };
}

/** 照明功能格的伺服器內容換成前端的設定；null 為沒有設定（舊設備），每格都空為空物件。 */
export function lightingFromBody(value: unknown): LightingConfig | undefined {
  if (value === null || value === undefined) return undefined;
  const body = record(value);
  const colorTemp = colorTempFromBody(body.colorTemp ?? {});
  const dimmer = record(body.dimmer);
  const pointId = typeof dimmer.pointId === 'string' ? dimmer.pointId : '';
  const config: LightingConfig = {
    ...(typeof body.switchPointId === 'string' && {
      switchPointId: body.switchPointId,
    }),
    ...(colorTemp && { colorTemp }),
  };
  if (dimmer.mode === 'stepless')
    return {
      ...config,
      dimmer: {
        mode: 'stepless',
        pointId,
        min: Number(dimmer.min),
        max: Number(dimmer.max),
      },
    };
  if (dimmer.mode === 'steps')
    return {
      ...config,
      dimmer: {
        mode: 'steps',
        pointId,
        steps: list(dimmer.steps).map((item) => {
          const step = record(item);
          return { value: Number(step.value), text: String(step.name ?? '') };
        }),
      },
    };
  return config;
}

/** 前端的照明功能格設定換成送給伺服器的內容；沒有設定為 null。 */
export function lightingToBody(lighting: LightingConfig | undefined) {
  if (!lighting) return null;
  const { dimmer } = lighting;
  return {
    switchPointId: lighting.switchPointId ?? null,
    dimmer: dimmer
      ? {
          mode: dimmer.mode,
          pointId: dimmer.pointId || null,
          ...(dimmer.mode === 'stepless'
            ? { min: dimmer.min, max: dimmer.max }
            : {
                steps: dimmer.steps.map(({ text, value }) => ({
                  name: text,
                  value,
                })),
              }),
        }
      : null,
    colorTemp: colorTempToBody(lighting.colorTemp),
  };
}

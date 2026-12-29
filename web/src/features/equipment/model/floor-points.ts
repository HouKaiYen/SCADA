import type { FloorPoint, IconState, SignalType } from '@/shared/floor-plan';
import { canWrite, isBitArea } from '@/features/communication';
import { comboIconState } from './bit-combo';
import { codeLook } from './code-look';
import { isNumeric, multiStates, rangeLabel } from './point-decoding';
import { type Equipment, type EquipmentData, type Point } from './equipment';
import { indexById } from './equipment-index';
import { binaryLook, defaultEquipmentIcon, defaultPointIcon } from './icons';
import { displayValue, hasOnOff, isAlarm } from './simulation';
import type { DeviceReadings } from '../api/device-readings';
import { nameOrUnnamed } from '@/shared/lib';

function signalOf(point: Point, data: EquipmentData): SignalType {
  const address = indexById(data.addresses).get(point.addressId);
  if (multiStates(point)) return 'MultiState';
  // 監控快照不提供通訊位址，依解碼方式與讀寫設定判斷
  const write = point.writable && (!address || canWrite(address.area));
  const bit =
    point.decode.kind === 'bit' || point.decode.kind === 'registerBit';
  if (bit || (address && isBitArea(address.area))) return write ? 'DO' : 'DI';
  return write ? 'AO' : 'AI';
}

/** 卡片上以讀值呈現的一個點位。 */
export function floorPointOf(
  point: Point,
  data: EquipmentData,
  readings: DeviceReadings,
  runPointId: string | undefined,
): FloorPoint {
  const { isOn, isDisabled, offlineText } = readings;
  const offline = readings.isOffline(point);
  const value = readings.valueOf(point);
  const armed = readings.armedOf(point);
  const alarm = !offline && isAlarm(point, value, armed);
  // 代碼對照可為每個代碼各自指定圖示，開與關的圖示互相獨立
  const own = offline ? undefined : codeLook(point, value);
  const ownIcon = own?.kind;
  const kind = ownIcon ?? point.icon ?? defaultPointIcon(point.decode.kind);
  // 警報開關關閉時照常顯示狀態，但不以異常外觀呈現；兩種狀態的代碼點位（例如 0=關機、1=開機）同數位
  const look =
    hasOnOff(point) && !offline && !ownIcon
      ? binaryLook(kind, isOn(point) && armed)
      : undefined;
  let state: IconState | undefined;
  if (own?.state) state = own.state;
  else if (point.decode.kind === 'bitCombo')
    state = offline ? undefined : comboIconState(kind, String(value));
  else if (look) state = look.state;
  else if (point.id === runPointId) state = isOn(point) ? 'running' : 'stopped';
  else if (hasOnOff(point)) state = isOn(point) ? 'on' : 'off';
  return {
    id: point.id,
    code: rangeLabel(point, data),
    label: nameOrUnnamed(point.pointName),
    value: offline ? offlineText(point) : displayValue(point, value),
    level: isDisabled(point)
      ? 'disabled'
      : offline
        ? 'offline'
        : alarm
          ? 'alarm'
          : 'normal',
    kind: look?.kind ?? kind,
    state,
    signal: signalOf(point, data),
    display: isNumeric(point.decode) ? 'value' : 'tile',
    disarmed: !armed || undefined,
  };
}

/** 設備標記的圖示與外觀，依狀態點位的讀值。 */
export function deviceAppearance(
  equipment: Equipment,
  runPoint: Point | undefined,
  readings: DeviceReadings,
) {
  const { isOn } = readings;
  // 狀態點位為代碼對照且目前代碼有指定圖示時，標記用該圖示（不再套用成對的開關外觀）
  const runOnline =
    runPoint && !readings.isOffline(runPoint) ? runPoint : undefined;
  const runOwn = runOnline
    ? codeLook(runOnline, readings.valueOf(runOnline))
    : undefined;
  const deviceKind =
    runOwn?.kind ??
    equipment.icon ??
    defaultEquipmentIcon(equipment.subsystemId);
  const runState =
    runOnline && hasOnOff(runOnline)
      ? isOn(runOnline)
        ? ('running' as const)
        : ('stopped' as const)
      : undefined;
  const deviceLook = runOwn
    ? { kind: runOwn.kind, state: runOwn.state ?? runState }
    : runOnline && hasOnOff(runOnline)
      ? binaryLook(deviceKind, isOn(runOnline))
      : undefined;
  return {
    kind: deviceLook?.kind ?? deviceKind,
    iconState: deviceLook?.state,
  };
}

import { useState } from 'react';
import {
  ControlButton,
  ControlSelect,
  ControlSwitch,
  SetpointInput,
} from '../../shared/floor-plan/controls';
import type {
  FloorDevice,
  FloorPoint,
  IconState,
  SignalType,
} from '../../shared/floor-plan/types';
import { pairIconState } from './bit-pair';
import { codeControl, isPulse, type CodeControl } from './code-control';
import { binaryLook, defaultEquipmentIcon, defaultPointIcon } from './icons';
import {
  canWrite,
  isBitArea,
  isNumeric,
  multiStates,
  rangeLabel,
  type Equipment,
  type IoData,
  type IoPoint,
} from './io';
import { demoReadings } from './io-store';
import { siteInfo } from './point-shared';
import {
  displayValue,
  isAlarm,
  isArmed,
  isBinary,
  simValue,
  type Simulation,
} from './simulation';

function signalOf(point: IoPoint, data: IoData): SignalType {
  const address = data.addresses.find((item) => item.id === point.addressId);
  if (multiStates(point)) return 'MultiState';
  const write = point.writable && address && canWrite(address.area);
  if (address && isBitArea(address.area)) return write ? 'DO' : 'DI';
  if (point.decode.kind === 'registerBit') return write ? 'DO' : 'DI';
  return write ? 'AO' : 'AI';
}

/**
 * 依「設備與點位」的設定組成監控卡片的內容。未模擬的點位顯示實際讀值；
 * 控制操作只改變畫面，正式版經設備控制入口送出。
 */
export function useEquipmentDevice({
  equipment,
  data,
  sim,
  onArm,
}: {
  equipment: Equipment;
  data: IoData;
  sim: Simulation;
  /** 切換點位的警報開關 */
  onArm?: (pointId: string, armed: boolean) => void;
}): FloorDevice {
  const site = siteInfo();
  const [commands, setCommands] = useState<Record<string, boolean>>({});
  const [setpoints, setSetpoints] = useState<Record<string, number>>({});
  const [pulses, setPulses] = useState<Record<string, number>>({});
  const [codeCommands, setCodeCommands] = useState<Record<string, string>>({});
  const points = data.points.filter(
    (item) => item.equipmentId === equipment.id,
  );
  const runPoint = points.find((item) => item.id === equipment.runPointId);
  const moduleOnline = (point: IoPoint) =>
    data.modules.find(
      (m) =>
        m.id === data.addresses.find((a) => a.id === point.addressId)?.moduleId,
    )?.online ?? false;
  const isOffline = (point: IoPoint) =>
    sim[point.id]?.offline === true || !moduleOnline(point);
  const isOn = (point: IoPoint) =>
    Number(simValue(point, sim, demoReadings)) === 1;
  const controlPoints = points.filter((point) => point.writable);
  // 具備警報開關的點位：開關顯示在卡片控制區，以點位名稱標示
  const armingPoints = points.filter(
    (point) => point.alarm.enabled && point.alarm.armingSwitch,
  );
  const actualText = (point: IoPoint) => {
    const feedback = points.find((item) => item.id === point.feedbackPointId);
    if (!feedback)
      return <span className="device-control__feedback">無實際值</span>;
    const value = simValue(feedback, sim, demoReadings);
    const text = isOffline(feedback)
      ? '—'
      : isBinary(feedback)
        ? String(Number(value) === 1 ? 1 : 0)
        : displayValue(feedback, value);
    return <span className="device-control__feedback">實際值：{text}</span>;
  };

  // 代碼控制的實際值：多狀態比對代碼，數位比對開或關
  const codeFeedback = (
    point: IoPoint,
    control: CodeControl,
    command: string,
  ) => {
    const feedback = points.find((item) => item.id === point.feedbackPointId);
    if (!feedback)
      return <span className="device-control__feedback">無實際值</span>;
    const value = simValue(feedback, sim, demoReadings);
    if (isOffline(feedback))
      return <span className="device-control__feedback">實際值：—</span>;
    const text = displayValue(feedback, value);
    const match = multiStates(feedback)
      ? String(value) === command
      : isBinary(feedback) && control.kind === 'switch'
        ? (Number(value) === 1) === (command === control.on.code)
        : undefined;
    return (
      <span
        className="device-control__feedback"
        data-status={
          match === undefined ? undefined : match ? 'match' : 'mismatch'
        }
      >
        實際值：{text}
        {match === undefined ? '' : match ? ' ✓' : ' 不符'}
      </span>
    );
  };

  const floorPoints: FloorPoint[] = points
    .filter((point) => !point.writable)
    .map((point) => {
      const offline = isOffline(point);
      const value = simValue(point, sim, demoReadings);
      const armed = isArmed(point, sim);
      const alarm = !offline && isAlarm(point, value, armed);
      const kind = point.icon ?? defaultPointIcon(point.decode.kind);
      // 警報開關關閉時照常顯示狀態，但不以異常外觀呈現
      const look =
        isBinary(point) && !offline
          ? binaryLook(kind, isOn(point) && armed)
          : undefined;
      let state: IconState | undefined;
      if (point.decode.kind === 'bitPair')
        state = offline ? undefined : pairIconState(kind, String(value));
      else if (look) state = look.state;
      else if (point.id === runPoint?.id)
        state = isOn(point) ? 'running' : 'stopped';
      else if (isBinary(point)) state = isOn(point) ? 'on' : 'off';
      return {
        id: point.id,
        code: rangeLabel(point, data),
        label: point.pointName || '（未命名）',
        value: offline ? '—' : displayValue(point, value),
        level: offline ? 'offline' : alarm ? 'alarm' : 'normal',
        kind: look?.kind ?? kind,
        state,
        signal: signalOf(point, data),
        display: isNumeric(point.decode) ? 'value' : 'tile',
        disarmed: !armed || undefined,
      };
    });

  const deviceKind =
    equipment.icon ?? defaultEquipmentIcon(equipment.subsystemId);
  const deviceLook =
    runPoint && isBinary(runPoint) && !isOffline(runPoint)
      ? binaryLook(deviceKind, isOn(runPoint))
      : undefined;

  return {
    id: `${site.subsystemName(equipment.subsystemId)}｜${site.floorName(equipment.floorId)}`,
    label: equipment.name,
    kind: deviceLook?.kind ?? deviceKind,
    iconState: deviceLook?.state,
    x: 50,
    y: 50,
    points: floorPoints,
    cardRows: equipment.cardRows,
    primaryPointId: runPoint?.id,
    iconSource: 'device',
    controls:
      controlPoints.length || armingPoints.length ? (
        <>
          {armingPoints.map((point) => {
            const label = point.pointName || '（未命名）';
            const armed = isArmed(point, sim);
            return (
              <div key={`arm-${point.id}`} className="device-control">
                <ControlSwitch
                  label={`${label} ${rangeLabel(point, data)} 警報開關`}
                  on={armed}
                  onToggle={() => onArm?.(point.id, !armed)}
                  onText="警報開啟"
                  offText="警報關閉"
                />
                <span className="device-control__feedback">{label}</span>
              </div>
            );
          })}
          {controlPoints.map((point) => {
            const label = point.pointName || '（未命名）';
            const code = rangeLabel(point, data);
            const control = codeControl(point);
            if (control) {
              const command =
                codeCommands[point.id] ??
                String(simValue(point, sim, demoReadings));
              const send = (next: string) =>
                setCodeCommands({ ...codeCommands, [point.id]: next });
              const feedbackNode = codeFeedback(point, control, command);
              if (control.kind === 'switch') {
                const on = command === control.on.code;
                return (
                  <div key={point.id} className="device-control">
                    <ControlSwitch
                      label={`${label} ${code}`}
                      on={on}
                      onToggle={() =>
                        send(on ? control.off.code : control.on.code)
                      }
                      onText={control.on.text || '開啟'}
                      offText={control.off.text || '關閉'}
                      disabled={isOffline(point)}
                    />
                    {feedbackNode}
                  </div>
                );
              }
              return (
                <ControlSelect
                  key={point.id}
                  label={`${label} ${code}`}
                  value={command}
                  options={control.options}
                  onSelect={send}
                  disabled={isOffline(point)}
                >
                  {feedbackNode}
                </ControlSelect>
              );
            }
            if (
              point.decode.kind === 'number' ||
              point.decode.kind === 'analog'
            )
              return (
                <SetpointInput
                  key={point.id}
                  label={label}
                  code={code}
                  value={setpoints[point.id] ?? 24}
                  unit={point.unit}
                  step={
                    Number(Math.pow(10, -point.decode.decimals).toFixed(6)) || 1
                  }
                  decimals={point.decode.decimals}
                  onSubmit={(value) =>
                    setSetpoints({ ...setpoints, [point.id]: value })
                  }
                >
                  {actualText(point)}
                </SetpointInput>
              );
            if (isPulse(point)) {
              const sent = pulses[point.id] ?? 0;
              return (
                <ControlButton
                  key={point.id}
                  label={`${label} ${code}`}
                  text={point.onText || '執行'}
                  onPress={() => setPulses({ ...pulses, [point.id]: sent + 1 })}
                  disabled={isOffline(point)}
                >
                  <span
                    className="device-control__feedback"
                    data-status={sent ? 'match' : 'no-feedback'}
                  >
                    {sent ? `已送出 ${sent} 次` : '只送出開'}
                  </span>
                  {point.feedbackPointId && actualText(point)}
                </ControlButton>
              );
            }
            const command = commands[point.id] ?? isOn(point);
            const toggle = () =>
              setCommands({ ...commands, [point.id]: !command });
            const feedback = points.find(
              (item) => item.id === point.feedbackPointId,
            );
            if (!feedback)
              return (
                <div key={point.id} className="device-control">
                  <ControlSwitch
                    label={`${label} ${code}`}
                    on={command}
                    onToggle={toggle}
                    onText={point.onText || '開啟'}
                    offText={point.offText || '關閉'}
                    disabled={isOffline(point)}
                  />
                  <span className="device-control__feedback">無實際值</span>
                </div>
              );
            const feedbackOn = isOn(feedback);
            const match = command === feedbackOn;
            return (
              <div key={point.id} className="device-control">
                <ControlSwitch
                  label={`${label} ${code}`}
                  on={command}
                  onToggle={toggle}
                  onText={point.onText || '開啟'}
                  offText={point.offText || '關閉'}
                  disabled={isOffline(point)}
                />
                <span
                  className="device-control__feedback"
                  data-status={match ? 'match' : 'mismatch'}
                >
                  {match
                    ? `實際值：${feedbackOn ? 1 : 0} ✓`
                    : `實際值：${feedbackOn ? 1 : 0} 不符`}
                </span>
              </div>
            );
          })}
        </>
      ) : undefined,
  };
}

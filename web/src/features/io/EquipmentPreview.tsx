import { useState } from 'react';
import {
  ControlButton,
  ControlSelect,
  ControlSwitch,
  SetpointInput,
} from '../../shared/floor-plan/controls';
import { DeviceCard } from '../../shared/floor-plan/DeviceCard';
import { summarizeDevice } from '../../shared/floor-plan/device-status';
import type {
  FloorDevice,
  FloorPoint,
  IconState,
  SignalType,
} from '../../shared/floor-plan/types';
import { StatusMarker } from '../../shared/ui/StatusMarker';
import '../../shared/floor-plan/floor-plan.css';
import { pairIconState } from './bit-pair';
import { codeControl, isPulse, type CodeControl } from './code-control';
import { defaultEquipmentIcon, defaultPointIcon, stateIcon } from './icons';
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
import './io.css';

function signalOf(point: IoPoint, data: IoData): SignalType {
  const address = data.addresses.find((item) => item.id === point.addressId);
  if (multiStates(point)) return 'MultiState';
  const write = point.writable && address && canWrite(address.area);
  if (address && isBitArea(address.area)) return write ? 'DO' : 'DI';
  if (point.decode.kind === 'registerBit') return write ? 'DO' : 'DI';
  return write ? 'AO' : 'AI';
}

/** 以監控相同的標記與卡片元件，依各點位的模擬值預覽設備呈現。 */
export function EquipmentPreview({
  equipment,
  data,
  sim,
  onArm,
}: {
  equipment: Equipment;
  data: IoData;
  sim: Simulation;
  /** 在預覽中切換點位的警報開關（只改變預覽） */
  onArm?: (pointId: string, armed: boolean) => void;
}) {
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
      let state: IconState | undefined;
      if (point.decode.kind === 'bitPair')
        state = offline ? undefined : pairIconState(kind, String(value));
      else if (point.id === runPoint?.id)
        state = isOn(point) ? 'running' : 'stopped';
      else if (isBinary(point)) state = isOn(point) ? 'on' : 'off';
      return {
        id: point.id,
        code: rangeLabel(point, data),
        label: point.pointName || '（未命名）',
        value: offline ? '—' : displayValue(point, value),
        level: offline ? 'offline' : alarm ? 'alarm' : 'normal',
        kind: stateIcon(
          kind,
          isBinary(point) && !offline ? isOn(point) : undefined,
        ),
        state,
        signal: signalOf(point, data),
        display: isNumeric(point.decode) ? 'value' : 'tile',
        disarmed: !armed || undefined,
      };
    });

  const device: FloorDevice = {
    id: `${site.subsystemName(equipment.subsystemId)}｜${site.floorName(equipment.floorId)}`,
    label: equipment.name,
    kind: stateIcon(
      equipment.icon ?? defaultEquipmentIcon(equipment.subsystemId),
      runPoint && isBinary(runPoint) && !isOffline(runPoint)
        ? isOn(runPoint)
        : undefined,
    ),
    x: 50,
    y: 50,
    points: floorPoints,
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
  const summary = summarizeDevice(device);

  return (
    <section className="equipment-preview" aria-label="圖控預覽">
      <div className="preview-head">
        <strong>圖控預覽</strong>
        <span className="hint">
          未模擬的點位顯示實際讀值（預覽版為示範資料）；在下方「模擬」欄可改為模擬值，可控制的點位直接操作卡片開關。
        </span>
      </div>
      <div className="preview-body">
        <div className="preview-marker">
          <StatusMarker
            kind={summary.icon.kind}
            state={summary.icon.state}
            frame={summary.frame}
            badge={summary.badge}
          />
          <small>標記</small>
        </div>
        <div className="preview-card">
          {points.length ? (
            <DeviceCard device={device} />
          ) : (
            <p className="hint">綁定點位後即可預覽卡片。</p>
          )}
        </div>
      </div>
      {!runPoint && (
        <p className="hint">尚未指定狀態點位，標記圖示固定顯示停止。</p>
      )}
    </section>
  );
}

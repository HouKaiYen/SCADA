import { useState, type ReactNode } from 'react';
import { useSentValues } from './use-sent-values';
import {
  ControlButton,
  ControlSelect,
  ControlSwitch,
  SetpointInput,
  type FloorDevice,
  type FloorPoint,
  type IconKind,
  type IconState,
  type SignalType,
} from '@/shared/floor-plan';
import { comboIconState } from '../model/bit-combo';
import {
  canSwitch,
  codeControl,
  isPulse,
  type CodeControl,
} from '../model/code-control';
import {
  binaryLook,
  defaultEquipmentIcon,
  defaultPointIcon,
} from '../model/icons';
import {
  isNumeric,
  multiStates,
  rangeLabel,
  type Equipment,
  type EquipmentData,
  type Point,
} from '../model/equipment';
import { armingText } from '../model/arming';
import {
  armingStates,
  releasablePoints,
  disabledPoints,
  liveReadings,
  noteArmingSwitched,
  pointOnline,
} from '../api/equipment-store';
import {
  controlFailure,
  controlPoint,
  releasePoint,
  switchArming,
  switchValue,
} from '../api/point-control';
import { noReadingReason, noReadingText } from '../model/no-reading';
import { siteInfo } from '../model/point-shared';
import {
  displayValue,
  isAlarm,
  isArmed,
  hasOnOff,
  isBinary,
  isOnValue,
  liveValue,
  simValue,
  type Simulation,
} from '../model/simulation';
import { canWrite, isBitArea } from '@/features/communication';
import type { ControlPermission } from '../model/control-permission';
import type { PointLinks } from '../model/point-links';

const numericReading = (value: number | string | undefined) =>
  value === undefined || value === '' || !Number.isFinite(Number(value))
    ? undefined
    : Number(value);

function signalOf(point: Point, data: EquipmentData): SignalType {
  const address = data.addresses.find((item) => item.id === point.addressId);
  if (multiStates(point)) return 'MultiState';
  // 監控快照不提供通訊位址，依解碼方式與讀寫設定判斷
  const write = point.writable && (!address || canWrite(address.area));
  const bit =
    point.decode.kind === 'bit' || point.decode.kind === 'registerBit';
  if (bit || (address && isBitArea(address.area))) return write ? 'DO' : 'DI';
  return write ? 'AO' : 'AI';
}

/**
 * 依「設備與點位」的設定組成監控卡片的內容。點位顯示實際讀值，沒有讀值時顯示「無讀值」與原因；
 * 控制操作只改變畫面，正式版經設備控制入口送出。
 */
/** 代碼對照點位目前代碼所指定的圖示。 */
export function codeLook(
  point: Point,
  value: number | string,
): { kind: IconKind; state?: IconState } | undefined {
  const item = multiStates(point)?.find(({ code }) => code === String(value));
  return item?.icon ? { kind: item.icon, state: item.iconState } : undefined;
}

export const codeIcon = (point: Point, value: number | string) =>
  codeLook(point, value)?.kind;

export function useEquipmentDevice({
  equipment,
  ...options
}: DeviceOptions & { equipment: Equipment }): FloorDevice {
  return useEquipmentDevices(options).deviceOf(equipment);
}

type DeviceOptions = {
  data: EquipmentData;
  /** 沒有權限的控制不顯示，可控制點位改以讀值呈現 */
  permission: ControlPermission;
  /** 點位總表的模擬值；設備與點位頁不提供模擬 */
  sim?: Simulation;
  /** 監控畫面：切換警報開關前確認，確認後送出命令並顯示伺服器的開關狀態 */
  armingControl?: boolean;
  /** 預覽：只在畫面上切換警報開關 */
  onArm?: (pointId: string, armed: boolean) => void;
  /** 開關送出指令 */
  onSwitch?: (point: Point, on: boolean) => void;
  /** 由自動連動控制的點位，停用手動開關 */
  linkedPointId?: string;
  /** 控制點位與警報開關旁的控制摘要，由使用端提供 */
  controlSummary: PointLinks['controlSummary'];
};

/** 同頁的多台設備共用一份操作狀態，圖面與側邊的同一台設備保持一致。 */
const noSimulation: Simulation = {};

export function useEquipmentDevices({
  data,
  permission,
  sim = noSimulation,
  armingControl,
  onArm,
  onSwitch,
  linkedPointId,
  controlSummary,
}: DeviceOptions) {
  const site = siteInfo();
  const commands = useSentValues<boolean>();
  const setpoints = useSentValues<number>();
  const codeCommands = useSentValues<string>();
  const [pulses, setPulses] = useState<Record<string, number>>({});
  const [controlError, setControlError] = useState<string>();
  /** 開關狀態存在共用的狀態表，切換成功後以計數重新繪製 */
  const [, setSwitched] = useState(0);
  const armedOf = (point: Point) => isArmed(point, sim, armingStates);
  /** 沒有真實讀值的原因；有模擬值（點位總表）時視為有讀值。 */
  const missingReason = (point: Point) =>
    sim[point.id]?.value !== undefined
      ? undefined
      : noReadingReason(point, {
          hasAddress: data.addresses.some(({ id }) => id === point.addressId),
          online: pointOnline(point, data),
          disabled: isDisabled(point),
          live: liveReadings,
        });
  /** 點位所屬通訊已停用（模擬值優先）。 */
  const isDisabled = (point: Point) =>
    sim[point.id]?.value === undefined && disabledPoints[point.id] === true;
  const isOffline = (point: Point) =>
    sim[point.id]?.offline === true || missingReason(point) !== undefined;
  /** 離線點位的顯示文字：沒有讀值時附原因。 */
  const offlineText = (point: Point) => {
    if (isDisabled(point)) return '已停用';
    const reason = missingReason(point);
    return reason ? noReadingText(reason) : '—';
  };

  /** 等待控制結果；失敗時顯示原因。 */
  function reportFailure(point: Point, sending: Promise<void>) {
    setControlError(undefined);
    sending.catch((error: unknown) =>
      setControlError(
        `${point.pointName || '（未命名）'}：${controlFailure(error)}`,
      ),
    );
  }
  /** 確認後送出警報開關命令；成功才改變畫面。 */
  function requestArming(equipment: Equipment, point: Point, armed: boolean) {
    const name = point.pointName || '（未命名）';
    const target = `「${equipment.name}－${name}」的警報開關`;
    const triggered =
      !isOffline(point) &&
      isAlarm(point, simValue(point, sim, liveReadings), true);
    const message = armed
      ? `確定開啟${target}？${triggered ? `\n${name} 目前正在偵測，開啟後會立即產生警報。` : ''}`
      : `確定關閉${target}？\n關閉後偵測不產生警報。`;
    if (!window.confirm(message)) return;
    setControlError(undefined);
    switchArming(point.id, armed).then(
      () => {
        noteArmingSwitched(point.id, armed);
        setSwitched((count) => count + 1);
      },
      (error: unknown) => setControlError(`${name}：${controlFailure(error)}`),
    );
  }
  /** 確認後交還設備自動控制；送出的值不再有效，改以讀值為準。 */
  function requestRelease(equipment: Equipment, point: Point) {
    const name = point.pointName || '（未命名）';
    if (
      !window.confirm(
        `確定將「${equipment.name}－${name}」交還設備自動控制？\n交還後由設備自己的排程或程式決定狀態。`,
      )
    )
      return;
    reportFailure(
      point,
      releasePoint(point.id).then(() => {
        commands.clear(point.id);
        setpoints.clear(point.id);
        codeCommands.clear(point.id);
      }),
    );
  }
  const isOn = (point: Point) =>
    isOnValue(point, simValue(point, sim, liveReadings));

  /** 開關的目前指令 */
  function isSwitchedOn(point: Point) {
    const control = codeControl(point);
    return control?.kind === 'switch'
      ? (codeCommands.sentValue(point.id) ??
          String(simValue(point, sim, liveReadings))) === control.on.code
      : (commands.sentValue(point.id) ?? isOn(point));
  }
  function sendSwitch(point: Point, on: boolean) {
    if (!canSwitch(point)) return;
    const code = codeControl(point);
    const value = switchValue(point, on);
    reportFailure(
      point,
      code?.kind === 'switch'
        ? codeCommands.send(point.id, (on ? code.on : code.off).code, value)
        : commands.send(point.id, on, value),
    );
    onSwitch?.(point, on);
  }
  const linkedProps = (point: Point) =>
    point.id === linkedPointId
      ? { disabled: true, text: '自動連動中' }
      : { disabled: isOffline(point) };

  /** onlyPointId：只列出這個點位與它的控制（點位總表的單點卡片）；實際值仍可取自同設備的其他點位 */
  function deviceOf(equipment: Equipment, onlyPointId?: string): FloorDevice {
    const points = data.points.filter(
      (item) => item.equipmentId === equipment.id,
    );
    const shown = onlyPointId
      ? points.filter(({ id }) => id === onlyPointId)
      : points;
    const runPoint = points.find((item) => item.id === equipment.runPointId);
    const controllable = (point: Point) =>
      point.writable && permission.point(equipment, point);
    const controlPoints = shown.filter(controllable);
    // 具備警報開關的點位：開關顯示在卡片控制區，以點位名稱標示
    const armingPoints = shown.filter(
      (point) => point.alarm.enabled && point.alarm.armingSwitch,
    );
    const canArm = permission.arming(equipment);
    const actualText = (point: Point) => {
      const feedback = points.find((item) => item.id === point.feedbackPointId);
      if (!feedback)
        return <span className="device-control__feedback">無實際值</span>;
      const value = simValue(feedback, sim, liveReadings);
      const text = isOffline(feedback)
        ? offlineText(feedback)
        : isBinary(feedback)
          ? String(Number(value) === 1 ? 1 : 0)
          : displayValue(feedback, value);
      return <span className="device-control__feedback">實際值：{text}</span>;
    };

    // 代碼控制的實際值：多狀態比對代碼，數位比對開或關
    const codeFeedback = (
      point: Point,
      control: CodeControl,
      command: string,
    ) => {
      const feedback = points.find((item) => item.id === point.feedbackPointId);
      if (!feedback)
        return <span className="device-control__feedback">無實際值</span>;
      const value = simValue(feedback, sim, liveReadings);
      if (isOffline(feedback))
        return (
          <span className="device-control__feedback">
            實際值：{offlineText(feedback)}
          </span>
        );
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

    const floorPoints: FloorPoint[] = shown
      .filter((point) => !controllable(point))
      .map((point) => {
        const offline = isOffline(point);
        const value = simValue(point, sim, liveReadings);
        const armed = armedOf(point);
        const alarm = !offline && isAlarm(point, value, armed);
        // 代碼對照可為每個代碼各自指定圖示，開與關的圖示互相獨立
        const own = offline ? undefined : codeLook(point, value);
        const ownIcon = own?.kind;
        const kind =
          ownIcon ?? point.icon ?? defaultPointIcon(point.decode.kind);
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
        else if (point.id === runPoint?.id)
          state = isOn(point) ? 'running' : 'stopped';
        else if (hasOnOff(point)) state = isOn(point) ? 'on' : 'off';
        return {
          id: point.id,
          code: rangeLabel(point, data),
          label: point.pointName || '（未命名）',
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
      });

    // 狀態點位為代碼對照且目前代碼有指定圖示時，標記用該圖示（不再套用成對的開關外觀）
    const runOnline = runPoint && !isOffline(runPoint) ? runPoint : undefined;
    const runOwn = runOnline
      ? codeLook(runOnline, simValue(runOnline, sim, liveReadings))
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
      id: equipment.id,
      code: `${site.subsystemName(equipment.subsystemId)}｜${site.pageName(equipment.pageId)}`,
      label: equipment.name,
      kind: deviceLook?.kind ?? deviceKind,
      iconState: deviceLook?.state,
      x: 50,
      y: 50,
      points: floorPoints,
      offlineControls: controlPoints.filter(
        (point) => isOffline(point) && !isDisabled(point),
      ).length,
      cardRows: equipment.cardRows,
      primaryPointId: runPoint?.id,
      iconSource: 'device',
      // 沒有警報開關的設備為 undefined
      disarmed: armingPoints.length
        ? armingPoints.every((point) => !armedOf(point))
        : undefined,
      controls:
        controlPoints.length || armingPoints.length ? (
          <>
            {controlError && (
              <p className="device-control__error" role="alert">
                {controlError}
              </p>
            )}
            {armingPoints.map((point) =>
              withSummary(
                point,
                true,
                (() => {
                  const label = point.pointName || '（未命名）';
                  const armed = armedOf(point);
                  const state = armingStates[point.id];
                  const unknown = armingControl && !state;
                  return (
                    <div key={`arm-${point.id}`} className="device-control">
                      {canArm ? (
                        <ControlSwitch
                          label={`${label} ${rangeLabel(point, data)} 警報開關`}
                          on={armed}
                          onToggle={() =>
                            armingControl
                              ? requestArming(equipment, point, !armed)
                              : onArm?.(point.id, !armed)
                          }
                          onText="警報開啟"
                          offText="警報關閉"
                          disabled={unknown}
                          text={unknown ? '狀態未知' : undefined}
                        />
                      ) : (
                        <strong>
                          {unknown
                            ? '狀態未知'
                            : armed
                              ? '警報開啟'
                              : '警報關閉'}
                        </strong>
                      )}
                      <span className="device-control__feedback">{label}</span>
                      {armingControl && (
                        <span className="device-control__feedback">
                          {armingText(state)}
                        </span>
                      )}
                    </div>
                  );
                })(),
              ),
            )}
            {controlPoints.map((point) =>
              withSummary(
                point,
                false,
                (() => {
                  const label = point.pointName || '（未命名）';
                  const code = rangeLabel(point, data);
                  const control = codeControl(point);
                  if (control) {
                    const command =
                      codeCommands.sentValue(point.id) ??
                      String(simValue(point, sim, liveReadings));
                    const send = (next: string) =>
                      reportFailure(
                        point,
                        codeCommands.send(point.id, next, Number(next)),
                      );
                    const feedbackNode = codeFeedback(point, control, command);
                    if (control.kind === 'switch') {
                      const on = command === control.on.code;
                      return (
                        <div key={point.id} className="device-control">
                          <ControlSwitch
                            label={`${label} ${code}`}
                            on={on}
                            onToggle={() => sendSwitch(point, !on)}
                            onText={control.on.text || '開啟'}
                            offText={control.off.text || '關閉'}
                            {...linkedProps(point)}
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
                  ) {
                    const current =
                      setpoints.sentValue(point.id) ??
                      numericReading(liveValue(point, liveReadings));
                    if (current === undefined)
                      return (
                        <div key={point.id} className="device-control">
                          <span className="device-control__feedback">
                            {label} {code}：{offlineText(point)}
                          </span>
                        </div>
                      );
                    return (
                      <SetpointInput
                        key={point.id}
                        label={label}
                        code={code}
                        value={current}
                        unit={point.unit}
                        step={
                          Number(
                            Math.pow(10, -point.decode.decimals).toFixed(6),
                          ) || 1
                        }
                        decimals={point.decode.decimals}
                        onSubmit={(value) => {
                          reportFailure(
                            point,
                            setpoints.send(point.id, value, value),
                          );
                        }}
                      >
                        {actualText(point)}
                      </SetpointInput>
                    );
                  }
                  if (isPulse(point)) {
                    const sent = pulses[point.id] ?? 0;
                    return (
                      <ControlButton
                        key={point.id}
                        label={`${label} ${code}`}
                        text={point.onText || '執行'}
                        onPress={() => {
                          setPulses({ ...pulses, [point.id]: sent + 1 });
                          reportFailure(
                            point,
                            controlPoint(point.id, 1).catch(
                              (error: unknown) => {
                                setPulses((current) => ({
                                  ...current,
                                  [point.id]: sent,
                                }));
                                throw error;
                              },
                            ),
                          );
                        }}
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
                  const command = isSwitchedOn(point);
                  const toggle = () => sendSwitch(point, !command);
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
                          {...linkedProps(point)}
                        />
                        <span className="device-control__feedback">
                          無實際值
                        </span>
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
                        {...linkedProps(point)}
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
                })(),
                armingControl && releasablePoints.has(point.id) && (
                  <div className="device-control">
                    <button
                      type="button"
                      aria-label={`${point.pointName || '（未命名）'} 交還設備自動控制`}
                      onClick={() => requestRelease(equipment, point)}
                    >
                      交還設備自動控制
                    </button>
                    <span className="device-control__feedback">
                      按下交還前，設備自己的排程不會生效
                    </span>
                  </div>
                ),
              ),
            )}
          </>
        ) : undefined,
    };
  }

  return {
    deviceOf,
    isOffline,
    isDisabled,
    isArmed: armedOf,
    isSwitchedOn,
    sendSwitch,
  };

  function withSummary(
    point: Point,
    arming: boolean,
    control: ReactNode,
    release?: ReactNode,
  ) {
    return (
      <div
        key={`${arming ? 'arm' : 'ctl'}-${point.id}`}
        className="device-control-group"
      >
        {control}
        {release}
        {controlSummary(point.id, arming)}
      </div>
    );
  }
}

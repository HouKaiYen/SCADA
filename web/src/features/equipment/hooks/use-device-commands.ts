import { useState } from 'react';
import { confirmAction } from '@/shared/ui';
import { noteArmingSwitched } from '../api/equipment-store';
import {
  controlFailure,
  releasePoint,
  switchArming,
  switchValue,
} from '../api/point-control';
import { canSwitch, codeControl } from '../model/code-control';
import type { Equipment, Point } from '../model/equipment';
import { isAlarm } from '../model/simulation';
import type { DeviceReadings } from '../api/device-readings';
import { useSentValues } from './use-sent-values';
import { nameOrUnnamed } from '@/shared/lib';

/** 監控卡片送出的控制：已送出的值、脈衝次數與失敗原因。 */
export function useDeviceCommands(
  readings: DeviceReadings,
  onSwitch?: (point: Point, on: boolean) => void,
) {
  const commands = useSentValues<boolean>();
  const setpoints = useSentValues<number>();
  const codeCommands = useSentValues<string>();
  const [pulses, setPulses] = useState<Record<string, number>>({});
  const [controlError, setControlError] = useState<string>();
  /** 開關狀態存在共用的狀態表，切換成功後以計數重新繪製 */
  const [, setSwitched] = useState(0);

  /** 等待控制結果；失敗時顯示原因。 */
  function reportFailure(point: Point, sending: Promise<void>) {
    setControlError(undefined);
    sending.catch((error: unknown) =>
      setControlError(
        `${nameOrUnnamed(point.pointName)}：${controlFailure(error)}`,
      ),
    );
  }
  /** 確認後送出警報開關命令；成功才改變畫面。 */
  async function requestArming(
    equipment: Equipment,
    point: Point,
    armed: boolean,
  ) {
    const name = nameOrUnnamed(point.pointName);
    const target = `「${equipment.name}－${name}」的警報開關`;
    const triggered =
      !readings.isOffline(point) &&
      isAlarm(point, readings.valueOf(point), true);
    const message = armed
      ? `確定開啟${target}？${triggered ? `\n${name} 目前正在偵測，開啟後會立即產生警報。` : ''}`
      : `確定關閉${target}？\n關閉後偵測不產生警報。`;
    if (
      !(await confirmAction({
        action: armed ? '開啟警報' : '關閉警報',
        message,
        danger: !armed,
      }))
    )
      return;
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
  async function requestRelease(equipment: Equipment, point: Point) {
    const name = nameOrUnnamed(point.pointName);
    if (
      !(await confirmAction({
        action: '交還',
        message: `確定將「${equipment.name}－${name}」交還設備自動控制？\n交還後由設備自己的排程或程式決定狀態。`,
      }))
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

  /** 開關的目前指令 */
  function isSwitchedOn(point: Point) {
    const control = codeControl(point);
    return control?.kind === 'switch'
      ? (codeCommands.sentValue(point.id) ??
          String(readings.valueOf(point))) === control.on.code
      : (commands.sentValue(point.id) ?? readings.isOn(point));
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

  return {
    setpoints,
    codeCommands,
    pulses,
    setPulses,
    controlError,
    clearControlError: () => setControlError(undefined),
    reportFailure,
    requestArming,
    requestRelease,
    isSwitchedOn,
    sendSwitch,
  };
}

export type DeviceCommands = ReturnType<typeof useDeviceCommands>;

import { useState } from 'react';
import {
  controlFailure,
  liveReadings,
  loadEquipmentData,
  switchValue,
  useControlPermission,
  useSentValues,
} from '@/features/equipment';
import {
  lightingColorTemps,
  lightingDimmers,
  lightingSwitches,
  permittedDimmers,
  permittedSwitches,
} from '../model/lighting-controls';

/**
 * 監控頁照明頁面的開關與調光：狀態取自伺服器的讀值；
 * 操作後在讀值更新前先顯示送出的指令，失敗時還原並說明原因。
 */
export function useLightingControls(pageId: string) {
  const data = loadEquipmentData();
  const permission = useControlPermission();
  const commands = useSentValues<boolean>();
  const levels = useSentValues<number>();
  const [controlError, setControlError] = useState<string>();

  const switches = lightingSwitches(data, pageId, liveReadings).map((item) => ({
    ...item,
    on: commands.sentValue(item.id) ?? item.on,
  }));
  const dimmers = lightingDimmers(data, pageId, liveReadings).map((item) => ({
    ...item,
    value: levels.sentValue(item.id) ?? item.value,
  }));

  const colorTemps = lightingColorTemps(data, pageId, liveReadings).map(
    (item) => ({
      ...item,
      value: levels.sentValue(item.id) ?? item.value,
    }),
  );

  function reportFailure(sending: Promise<void>) {
    setControlError(undefined);
    sending.catch((error: unknown) => setControlError(controlFailure(error)));
  }

  function toggle(id: string, on: boolean) {
    const point = data.points.find((item) => item.id === id);
    if (!point) return;
    reportFailure(commands.send(id, on, switchValue(point, on)));
  }

  function dim(id: string, value: number) {
    reportFailure(levels.send(id, value, value));
  }

  return {
    switches: permittedSwitches(switches, data, permission),
    dimmers: permittedDimmers(dimmers, data, permission),
    colorTemps: permittedDimmers(colorTemps, data, permission),
    toggle,
    dim,
    controlError,
    clearControlError: () => setControlError(undefined),
  };
}

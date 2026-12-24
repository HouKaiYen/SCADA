import { useState } from 'react';
import {
  controlFailure,
  controlPoint,
  liveReadings,
  loadEquipmentData,
  switchValue,
} from '@/features/equipment';
import {
  lightingColorTemps,
  lightingDimmers,
  lightingSwitches,
} from '../model/lighting';

const without = (record: Record<string, unknown>, key: string) => {
  const rest = { ...record };
  delete rest[key];
  return rest;
};

/**
 * 監控頁照明頁面的開關與調光：狀態取自伺服器的讀值；
 * 操作後在讀值更新前先顯示送出的指令，失敗時還原並說明原因。
 */
export function useLightingControls(pageId: string) {
  const data = loadEquipmentData();
  const [commands, setCommands] = useState<Record<string, boolean>>({});
  const [levels, setLevels] = useState<Record<string, number>>({});
  const [controlError, setControlError] = useState<string>();

  const switches = lightingSwitches(data, pageId, liveReadings).map((item) => ({
    ...item,
    on: commands[item.id] ?? item.on,
  }));
  const dimmers = lightingDimmers(data, pageId, liveReadings).map((item) => ({
    ...item,
    value: levels[item.id] ?? item.value,
  }));

  const colorTemps = lightingColorTemps(data, pageId, liveReadings).map(
    (item) => ({ ...item, value: levels[item.id] ?? item.value }),
  );

  function toggle(id: string, on: boolean) {
    const point = data.points.find((item) => item.id === id);
    if (!point) return;
    setControlError(undefined);
    setCommands((current) => ({ ...current, [id]: on }));
    controlPoint(id, switchValue(point, on)).catch((error: unknown) => {
      setCommands((current) => without(current, id) as Record<string, boolean>);
      setControlError(controlFailure(error));
    });
  }

  function dim(id: string, value: number) {
    setControlError(undefined);
    setLevels((current) => ({ ...current, [id]: value }));
    controlPoint(id, value).catch((error: unknown) => {
      setLevels((current) => without(current, id) as Record<string, number>);
      setControlError(controlFailure(error));
    });
  }

  return { switches, dimmers, colorTemps, toggle, dim, controlError };
}

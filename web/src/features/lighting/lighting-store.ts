import { planSize, scaleLights, type Light, type PlanSize } from './lighting';

const key = (floorId: string) => `scada-preview-lighting-${floorId}`;

/** 尚未儲存過時為 undefined。 */
export function loadLights(
  floorId: string,
  size: PlanSize,
): Light[] | undefined {
  try {
    const value: unknown = JSON.parse(
      localStorage.getItem(key(floorId)) ?? 'null',
    );
    return Array.isArray(value)
      ? scaleLights(value as Light[], planSize, size)
      : undefined;
  } catch {
    return undefined;
  }
}

export function saveLights(
  floorId: string,
  lights: readonly Light[],
  size: PlanSize,
) {
  localStorage.setItem(
    key(floorId),
    JSON.stringify(scaleLights(lights, size, planSize)),
  );
}

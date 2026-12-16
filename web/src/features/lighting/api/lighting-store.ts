import {
  planSize,
  scaleLights,
  type Light,
  type PlanSize,
} from '../model/lighting';

const key = (pageId: string) => `scada-preview-lighting-${pageId}`;

/** 尚未儲存過時為 undefined。 */
export function loadLights(
  pageId: string,
  size: PlanSize,
): Light[] | undefined {
  try {
    const value: unknown = JSON.parse(
      localStorage.getItem(key(pageId)) ?? 'null',
    );
    return Array.isArray(value)
      ? scaleLights(value as Light[], planSize, size)
      : undefined;
  } catch {
    return undefined;
  }
}

export function saveLights(
  pageId: string,
  lights: readonly Light[],
  size: PlanSize,
) {
  localStorage.setItem(
    key(pageId),
    JSON.stringify(scaleLights(lights, size, planSize)),
  );
}

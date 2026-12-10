import type { Light } from './lighting';

const key = (floorId: string) => `scada-preview-lighting-${floorId}`;

/** 尚未儲存過時為 undefined。 */
export function loadLights(floorId: string): Light[] | undefined {
  try {
    const value: unknown = JSON.parse(
      localStorage.getItem(key(floorId)) ?? 'null',
    );
    return Array.isArray(value) ? (value as Light[]) : undefined;
  } catch {
    return undefined;
  }
}

export function saveLights(floorId: string, lights: readonly Light[]) {
  localStorage.setItem(key(floorId), JSON.stringify(lights));
}

import type { Accumulated, ReliabilityBindings } from '../model/reliability';

const key = 'scada-preview-reliability';

export function loadBindings(): ReliabilityBindings {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? '{}');
    return value && typeof value === 'object'
      ? (value as ReliabilityBindings)
      : {};
  } catch {
    return {};
  }
}

export function saveBindings(bindings: ReliabilityBindings) {
  localStorage.setItem(key, JSON.stringify(bindings));
}

/** 預覽用的累計時間，依設備固定；正式版由後端累計。 */
export function demoAccumulated(equipmentId: string): Accumulated {
  const seed = [...equipmentId].reduce(
    (hash, char) => (hash * 31 + char.charCodeAt(0)) % 9973,
    7,
  );
  return {
    runMinutes: 60_000 + seed * 9,
    overloadMinutes: (seed * 7) % 4000,
    offlineMinutes: (seed * 13) % 900,
  };
}

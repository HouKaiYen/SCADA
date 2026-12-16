import { sortByOrder } from '@/shared/lib';
import { subsystems, type PreviewSubsystem } from '../model/preview-subsystems';

const key = 'scada-preview-subsystem-order';

function loadOrder(): string[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(value)
      ? value.filter((id): id is string => typeof id === 'string')
      : [];
  } catch {
    return [];
  }
}

export function saveSubsystemOrder(ids: readonly string[]) {
  localStorage.setItem(key, JSON.stringify(ids));
}

/** 依案場設定的順序；導覽、清單與選單都以此排列。 */
export const orderedSubsystems = (): PreviewSubsystem[] =>
  sortByOrder(subsystems, loadOrder(), ({ id }) => id);

export function isConfigured(id: string) {
  return localStorage.getItem(`scada-preview-subsystem-${id}`) !== 'disabled';
}

export function setConfigured(id: string, enabled: boolean) {
  localStorage.setItem(
    `scada-preview-subsystem-${id}`,
    enabled ? 'enabled' : 'disabled',
  );
}

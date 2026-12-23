import type { ControlGroup, VirtualButton } from '../model/virtual-button';

/** 【畫面範例】虛擬按鍵暫存於瀏覽器；正式版改存後端。 */
const key = 'scada-sample-virtual-buttons';
const stateKey = 'scada-sample-virtual-button-states';

export function loadButtons(): VirtualButton[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(key) ?? 'null');
    return Array.isArray(stored) ? (stored as VirtualButton[]) : [];
  } catch {
    return [];
  }
}

export function saveButtons(buttons: readonly VirtualButton[]) {
  localStorage.setItem(key, JSON.stringify(buttons));
}

/** 開關型按鍵目前的狀態（0 關、1 開）。 */
export function loadButtonStates(): Record<string, number> {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(stateKey) ?? '{}');
    return typeof stored === 'object' && stored !== null
      ? (stored as Record<string, number>)
      : {};
  } catch {
    return {};
  }
}

export function saveButtonState(id: string, value: number) {
  localStorage.setItem(
    stateKey,
    JSON.stringify({ ...loadButtonStates(), [id]: value }),
  );
}

const groupKey = 'scada-sample-control-groups';

export function loadControlGroups(): ControlGroup[] {
  try {
    const stored: unknown = JSON.parse(
      localStorage.getItem(groupKey) ?? 'null',
    );
    if (!Array.isArray(stored)) return [];
    // 早期範例的成員只有點位 id（沒有各自的值），不再使用
    return (stored as ControlGroup[]).map((group) => ({
      ...group,
      members: (group.members ?? []).filter(
        (item) => typeof item === 'object' && item !== null,
      ),
    }));
  } catch {
    return [];
  }
}

export function saveControlGroups(groups: readonly ControlGroup[]) {
  localStorage.setItem(groupKey, JSON.stringify(groups));
}

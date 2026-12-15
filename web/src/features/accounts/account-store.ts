import { subsystems } from '@/features/subsystems/preview-subsystems';
import { seedState, type AccountState } from './account-model';

const key = 'scada-preview-accounts-v3';

export const subsystemIds = subsystems.map(({ id }) => id);
export const subsystemName = (id: string) =>
  subsystems.find((item) => item.id === id)?.name ?? id;

/** 預覽以瀏覽器保存；正式版改由伺服器 API 提供。 */
export function loadAccountState(): AccountState {
  try {
    const raw = localStorage.getItem(key);
    if (raw) return JSON.parse(raw) as AccountState;
  } catch {
    // 資料損毀時回到示範資料
  }
  return seedState(subsystemIds);
}

export function saveAccountState(state: AccountState) {
  localStorage.setItem(key, JSON.stringify(state));
}

export function resetAccountState(): AccountState {
  localStorage.removeItem(key);
  return seedState(subsystemIds);
}

let counter = 0;
export const createAccountId = () =>
  `x${Date.now().toString(36)}${(counter += 1)}`;

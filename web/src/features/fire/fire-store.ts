import type { BoardChoices } from './fire-board';

const key = 'scada-preview-fire-groups';

export function loadBoardChoices(): BoardChoices {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? '{}');
    return value && typeof value === 'object' ? (value as BoardChoices) : {};
  } catch {
    return {};
  }
}

export function saveBoardChoices(choices: BoardChoices) {
  localStorage.setItem(key, JSON.stringify(choices));
}

import { sortByOrder } from '../../shared/ordering/ordering';

const key = 'scada-preview-energy-order';

export function loadCardOrder(): string[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(value)
      ? value.filter((id): id is string => typeof id === 'string')
      : [];
  } catch {
    return [];
  }
}

export function saveCardOrder(ids: readonly string[]) {
  localStorage.setItem(key, JSON.stringify(ids));
}

export const orderCards = <T extends { readonly equipment: { id: string } }>(
  cards: readonly T[],
  order: readonly string[],
): T[] => sortByOrder(cards, order, ({ equipment }) => equipment.id);

/** 更新一個頁面的順序，保留另一頁面已儲存的順序。 */
export const mergeOrder = (
  saved: readonly string[],
  page: readonly string[],
): string[] => [...saved.filter((id) => !page.includes(id)), ...page];

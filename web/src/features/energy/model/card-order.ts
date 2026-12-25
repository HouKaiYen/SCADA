import { sortByOrder } from '@/shared/lib';

export const orderCards = <T extends { readonly equipment: { id: string } }>(
  cards: readonly T[],
  order: readonly string[],
): T[] => sortByOrder(cards, order, ({ equipment }) => equipment.id);

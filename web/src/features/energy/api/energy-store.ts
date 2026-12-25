import { queryOptions } from '@tanstack/react-query';
import { api, send } from '@/shared/api';
import type { MeterKind } from '@/features/equipment';
import {
  sameVirtual,
  type SavedVirtualMeter,
  type VirtualMeter,
} from '../model/virtual-meter';

export type CardOrder = {
  readonly revision: number;
  readonly equipmentIds: readonly string[];
};
export type EnergySettings = {
  readonly virtualMeters: readonly SavedVirtualMeter[];
  readonly orders: Readonly<Record<MeterKind, CardOrder>>;
};

async function loadOrder(kind: MeterKind) {
  const body: unknown = await send(
    api.GET('/api/meter-card-orders/{kind}', { params: { path: { kind } } }),
  );
  return body as CardOrder;
}

async function loadVirtualMeters() {
  const body: unknown = await send(api.GET('/api/virtual-meters'));
  return body as SavedVirtualMeter[];
}

export const energySettingsQuery = queryOptions({
  queryKey: ['energy-settings'],
  queryFn: async (): Promise<EnergySettings> => {
    const [virtualMeters, electric, water] = await Promise.all([
      loadVirtualMeters(),
      loadOrder('electric'),
      loadOrder('water'),
    ]);
    return { virtualMeters, orders: { electric, water } };
  },
});

/** 儲存一頁的卡片順序，監控區依此排列。 */
export const saveCardOrder = (
  kind: MeterKind,
  { revision, equipmentIds }: CardOrder,
) =>
  send(
    api.PUT('/api/meter-card-orders/{kind}', {
      params: { path: { kind } },
      body: { revision, equipmentIds: [...equipmentIds] },
    }),
  );

/** 送出有變動的虛擬電表；先刪除，讓名稱可以立即重複使用。 */
export async function saveVirtualMeters(
  saved: readonly SavedVirtualMeter[],
  draft: readonly VirtualMeter[],
) {
  for (const { id, revision } of saved)
    if (!draft.some((item) => item.id === id))
      await send(
        api.DELETE('/api/virtual-meters/{id}', {
          params: { path: { id }, query: { revision } },
        }),
      );
  for (const item of draft) {
    const before = saved.find(({ id }) => id === item.id);
    if (before && sameVirtual(before, item)) continue;
    const { id, name, memberIds, items } = item;
    await send(
      api.PUT('/api/virtual-meters/{id}', {
        params: { path: { id } },
        body: {
          revision: before?.revision ?? 0,
          name,
          memberIds: [...memberIds],
          items: items ? [...items] : null,
        },
      }),
    );
  }
}

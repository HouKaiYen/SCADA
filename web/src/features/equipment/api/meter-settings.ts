import { api, send } from '@/shared/api';
import type { Equipment, MeterItemKey, Point } from '../model/equipment';
import { energySubsystem, meterKindOf } from '../model/meter';

type Client = typeof api;

/** 伺服器保存的一顆表：類型、模組、勾選與顯示的項目，以及各項目對應的點位。 */
type MeterView = {
  readonly equipmentId: string;
  readonly revision: number;
  readonly kind: NonNullable<Equipment['meter']>['kind'];
  readonly moduleId: string | null;
  readonly items: readonly MeterItemKey[] | null;
  readonly display: readonly MeterItemKey[] | null;
  readonly points: readonly {
    readonly pointId: string;
    readonly item: MeterItemKey;
  }[];
};

type Data = {
  readonly equipment: readonly Equipment[];
  readonly points: readonly Point[];
};

/** 讀取全部電表與水表的設定。 */
export const loadMeters = async (client: Client = api) =>
  (await send(client.GET('/api/meters'))) as unknown as readonly MeterView[];

/** 把電表設定與量測項目併入設備與點位；尚未設定過的表（修訂號 0）不帶設定，畫面依預設顯示。 */
export function withMeters<T extends Data>(
  data: T,
  meters: readonly MeterView[],
): T {
  const saved = new Map(
    meters
      .filter(({ revision }) => revision > 0)
      .map((meter) => [meter.equipmentId, meter]),
  );
  const items = new Map(
    meters.flatMap(({ points }) =>
      points.map(({ pointId, item }) => [pointId, item]),
    ),
  );
  return {
    ...data,
    equipment: data.equipment.map((item) => {
      const meter = saved.get(item.id);
      if (!meter) return item;
      const { kind, moduleId, items: measured, display } = meter;
      return {
        ...item,
        meter: {
          kind,
          moduleId: moduleId ?? '',
          ...(measured && { items: measured }),
          ...(display && { display }),
        },
      };
    }),
    points: data.points.map((point) => {
      const meterItem = items.get(point.id);
      return meterItem ? { ...point, meterItem } : point;
    }),
  };
}

const meterBody = (equipment: Equipment, points: readonly Point[]) => ({
  kind: meterKindOf(equipment),
  moduleId: equipment.meter?.moduleId || null,
  items: equipment.meter?.items ? [...equipment.meter.items] : null,
  display: equipment.meter?.display ? [...equipment.meter.display] : null,
  points: points
    .filter((point) => point.equipmentId === equipment.id && point.meterItem)
    .map(({ id, meterItem }) => ({ pointId: id, item: meterItem })),
});

/** 送出有變動的電表設定；量測項目引用點位，要在點位存入後才送。 */
export async function saveMeter(
  equipment: Equipment,
  points: readonly Point[],
  before: Data & { readonly meterRevisions?: Readonly<Record<string, number>> },
  client: Client,
) {
  if (equipment.subsystemId !== energySubsystem) return;
  const next = meterBody(equipment, points);
  const previous = before.equipment.find(({ id }) => id === equipment.id);
  const known =
    previous?.subsystemId === energySubsystem
      ? meterBody(previous, before.points)
      : undefined;
  if (
    known
      ? JSON.stringify(known) === JSON.stringify(next)
      : !equipment.meter && next.points.length === 0
  )
    return;
  await send(
    client.PUT('/api/meters/{id}', {
      params: { path: { id: equipment.id } },
      body: {
        revision: before.meterRevisions?.[equipment.id] ?? 0,
        ...next,
      } as never,
    }),
  );
}

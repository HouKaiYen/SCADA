import { wordsOf, type Address } from '@/features/communication';
import {
  bitRange,
  type Equipment,
  type EquipmentData,
  type Point,
} from '@/features/equipment';
import { maxLoops } from './device-template';
import { comboIds } from './template-settings';

export type PlacedPoint = { readonly point: Point; readonly address: Address };

/** 一台設備在這個模組上的點位；base 為最前面的位址。 */
export type Loop = {
  readonly equipment: Equipment;
  readonly points: readonly PlacedPoint[];
  readonly elsewhere: number;
  readonly base: number;
};

/** 在這個模組上有點位的設備，依位址排列。 */
export function loopsOn(
  data: EquipmentData,
  addresses: ReadonlyMap<string, Address>,
): Loop[] {
  return data.equipment
    .flatMap((equipment) => {
      const all = data.points.filter(
        (point) => point.equipmentId === equipment.id,
      );
      const points = all.flatMap((point) => {
        const address = addresses.get(point.addressId);
        return address &&
          comboIds(point.decode).every((id) => addresses.has(id))
          ? [{ point, address }]
          : [];
      });
      return points.length === 0
        ? []
        : [
            {
              equipment,
              points,
              elsewhere: all.length - points.length,
              base: Math.min(...points.map(({ address }) => address.offset)),
            },
          ];
    })
    .sort((a, b) => a.base - b.base);
}

/** 點位在這台設備內的相對位置與佔用範圍；兩台設備全部相同才算排列相同。 */
export const positionOf = (
  { point, address }: PlacedPoint,
  base: number,
  addresses: ReadonlyMap<string, Address>,
) =>
  [
    address.area,
    address.offset - base,
    point.decode.kind,
    point.decode.kind === 'number' ? wordsOf(point.decode.format) : 1,
    bitRange(point.decode)?.join('-'),
    ...comboIds(point.decode).map((id) => {
      const { area, offset } = addresses.get(id)!;
      return `${area}:${offset - base}`;
    }),
  ].join('|');

/** 排列相同且位址等距的設備為一組。 */
export function groupsOf(
  loops: readonly Loop[],
  addresses: ReadonlyMap<string, Address>,
): Loop[][] {
  const alike = new Map<string, Loop[]>();
  for (const loop of loops) {
    const { equipment, points, base } = loop;
    const layout = [
      equipment.subsystemId,
      equipment.meter?.kind,
      ...points.map((item) => positionOf(item, base, addresses)).sort(),
    ].join('；');
    alike.set(layout, [...(alike.get(layout) ?? []), loop]);
  }
  const groups: Loop[][] = [];
  for (let rest of alike.values())
    while (rest.length > 0) {
      const [first, second] = rest;
      const stride = second ? second.base - first!.base : 0;
      const spaced = (loop: Loop) => {
        const shift = loop.base - first!.base;
        return (
          loop === first ||
          (stride > 0 && shift % stride === 0 && shift / stride < maxLoops)
        );
      };
      groups.push(rest.filter(spaced));
      rest = rest.filter((loop) => !spaced(loop));
    }
  return groups.sort((a, b) => b.length - a.length);
}

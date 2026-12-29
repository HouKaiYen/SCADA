import type { Point, EquipmentData } from './equipment';
import { type Address, wordsOf } from '@/features/communication';
import { indexById, addressAfter } from './equipment-index';
import { nameOrUnnamed } from '@/shared/lib';

/** 實際值設定的說明，例如「實際值：運轉回授」。 */
export function accessSummary(point: Point, data: EquipmentData) {
  if (!point.writable) return '';
  const feedback = data.points.find(
    (item) => item.id === point.feedbackPointId,
  );
  return feedback ? `實際值：${feedback.pointName}` : '無實際值';
}

/** 點位實際使用的位址（數值型別可能跨多個暫存器）；缺少的暫存器回傳 undefined。 */
export function usedAddresses(
  point: Point,
  addresses: readonly Address[],
): (Address | undefined)[] {
  const byId = indexById(addresses);
  const start = byId.get(point.addressId);
  if (!start) return [undefined];
  if (point.decode.kind === 'bitCombo')
    return [start, ...point.decode.otherAddressIds.map((id) => byId.get(id))];
  const count =
    point.decode.kind === 'number' ? wordsOf(point.decode.format) : 1;
  return Array.from({ length: count }, (_, index) =>
    addressAfter(addresses, start, index),
  );
}

type SourceUser = { readonly point: Point; readonly role: string };
type AddressUsageIndex = {
  readonly byAddress: ReadonlyMap<string, readonly Point[]>;
  readonly sourcesByAddress: ReadonlyMap<string, readonly SourceUser[]>;
};

const emptyPoints: readonly Point[] = [];
const emptySources: readonly SourceUser[] = [];
const usageCache = new WeakMap<
  readonly Point[],
  WeakMap<readonly Address[], AddressUsageIndex>
>();

/**
 * 一次掃描建立「位址 → 佔用點位／來源點位」索引，並依 points 與 addresses 陣列參考快取。
 * 讓 AssignmentPage、AddressCheck、AddressPicker 與 addressUsage 從 O(|A| × |P|) 降為 O(|P|) 建表 + O(1) 查詢。
 */
function addressUsageIndex(data: EquipmentData): AddressUsageIndex {
  const byPoints = usageCache.get(data.points);
  const cached = byPoints?.get(data.addresses);
  if (cached) return cached;

  const byAddress = new Map<string, Point[]>();
  const sourcesByAddress = new Map<string, SourceUser[]>();
  const pushPoint = (addressId: string, point: Point) => {
    const list = byAddress.get(addressId);
    if (list) list.push(point);
    else byAddress.set(addressId, [point]);
  };
  const pushSource = (addressId: string, point: Point, role: string) => {
    const list = sourcesByAddress.get(addressId);
    const entry = { point, role };
    if (list) list.push(entry);
    else sourcesByAddress.set(addressId, [entry]);
  };

  const addressesById = indexById(data.addresses);
  for (const point of data.points) {
    const start = addressesById.get(point.addressId);
    if (start) {
      if (point.decode.kind === 'bitCombo') {
        const seen = new Set<string>([start.id]);
        pushPoint(start.id, point);
        for (const id of point.decode.otherAddressIds) {
          const other = addressesById.get(id);
          if (other && !seen.has(other.id)) {
            seen.add(other.id);
            pushPoint(other.id, point);
          }
        }
      } else {
        const count =
          point.decode.kind === 'number' ? wordsOf(point.decode.format) : 1;
        const seen = count > 1 ? new Set<string>() : undefined;
        for (let index = 0; index < count; index++) {
          const address =
            index === 0 ? start : addressAfter(data.addresses, start, index);
          if (address && (!seen || !seen.has(address.id))) {
            seen?.add(address.id);
            pushPoint(address.id, point);
          }
        }
      }
    }

    if (point.decode.kind === 'number') {
      const { decimalsSource, multiplierSource } = point.decode;
      if (decimalsSource && decimalsSource === multiplierSource) {
        pushSource(decimalsSource, point, '小數位來源、放大倍率來源');
      } else {
        if (decimalsSource) pushSource(decimalsSource, point, '小數位來源');
        if (multiplierSource)
          pushSource(multiplierSource, point, '放大倍率來源');
      }
    }
  }

  const index: AddressUsageIndex = { byAddress, sourcesByAddress };
  if (byPoints) byPoints.set(data.addresses, index);
  else usageCache.set(data.points, new WeakMap([[data.addresses, index]]));
  return index;
}

export function pointsOnAddress(addressId: string, data: EquipmentData) {
  return addressUsageIndex(data).byAddress.get(addressId) ?? emptyPoints;
}

/** 以此位址作為小數位或倍率來源的點位。 */
export function sourceUsers(addressId: string, data: EquipmentData) {
  return (
    addressUsageIndex(data).sourcesByAddress.get(addressId) ?? emptySources
  );
}

/** 移除點位，並清除以它作為實際值的可控制點位設定。 */
export function removePoint(
  data: EquipmentData,
  pointId: string,
): EquipmentData {
  return {
    ...data,
    equipment: data.equipment.map((item) => {
      // 伺服器不接受排列中含有不存在的點位
      const arranged = item.cardRows?.some((row) => row.includes(pointId))
        ? {
            ...item,
            cardRows: item.cardRows
              .map((row) => row.filter((id) => id !== pointId))
              .filter((row) => row.length > 0),
          }
        : item;
      const unrun =
        arranged.runPointId === pointId
          ? { ...arranged, runPointId: undefined }
          : arranged;
      const { lighting } = unrun;
      if (!lighting) return unrun;
      return {
        ...unrun,
        lighting: {
          ...lighting,
          switchPointId:
            lighting.switchPointId === pointId
              ? undefined
              : lighting.switchPointId,
          dimmer:
            lighting.dimmer?.pointId === pointId ? undefined : lighting.dimmer,
          colorTemp:
            lighting.colorTemp?.pointId === pointId
              ? undefined
              : lighting.colorTemp,
        },
      };
    }),
    points: data.points
      .filter((item) => item.id !== pointId)
      .map((item) =>
        item.feedbackPointId === pointId
          ? { ...item, feedbackPointId: undefined }
          : item,
      ),
  };
}

/** 移除前的確認訊息，說明會受影響的實際值設定。 */
export function removeConfirmText(data: EquipmentData, point: Point) {
  const dependents = data.points.filter(
    (item) => item.feedbackPointId === point.id,
  );
  return (
    `確定移除點位「${nameOrUnnamed(point.pointName)}」？通訊位址會保留為未使用。` +
    (dependents.length
      ? `
「${dependents.map((item) => item.pointName).join('」、「')}」以它作為實際值，將改為無實際值。`
      : '')
  );
}

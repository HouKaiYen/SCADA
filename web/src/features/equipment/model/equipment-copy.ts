import { formatRef, type Address } from '@/features/communication';
import { type Equipment, type EquipmentData, type Point } from './equipment';

export type CopyOptions = { name: string; pageId: string; offset: number };

/** 同模組、同區段位移後的位址。 */
function shifted(
  addresses: readonly Address[],
  source: Address,
  offset: number,
) {
  return addresses.find(
    (item) =>
      item.moduleId === source.moduleId &&
      item.area === source.area &&
      item.offset === source.offset + offset,
  );
}

/**
 * 複製設備與其點位：點位位址依位移遞增（同模組、同區段），實際值、狀態點位與卡片排列對應到複製出的點位；
 * 小數位與倍率來源維持原位址。任一目標位址尚未建立時不複製，回傳缺少的位址。
 */
/** 指定的頁面不一定出現複製出的設備（伺服器會拒絕），只沿用「警報位置與攝影機」。 */
const copiedTarget = (target: Equipment['alarmTarget']) =>
  target?.kind === 'locate' ? target : undefined;

export function copyEquipment(
  data: EquipmentData,
  equipmentId: string,
  { name, pageId, offset }: CopyOptions,
  createId: () => string,
): { data: EquipmentData; equipment?: Equipment; missing: string[] } {
  const source = data.equipment.find((item) => item.id === equipmentId);
  if (!source) return { data, missing: [] };
  const points = data.points.filter((item) => item.equipmentId === equipmentId);
  const missing = new Set<string>();
  const target = (addressId: string) => {
    const address = data.addresses.find((item) => item.id === addressId);
    if (!address) return undefined;
    const next = shifted(data.addresses, address, offset);
    if (!next) missing.add(formatRef(address.area, address.offset + offset));
    return next?.id;
  };
  const moved = points.map((point) => ({
    point,
    addressId: target(point.addressId),
    otherAddressIds:
      point.decode.kind === 'bitCombo'
        ? point.decode.otherAddressIds.map(target)
        : [],
  }));
  if (missing.size) return { data, missing: [...missing].sort() };

  const ids = new Map(points.map((point) => [point.id, createId()]));
  const equipment: Equipment = {
    ...source,
    id: createId(),
    name,
    pageId,
    alarmTarget: copiedTarget(source.alarmTarget),
    runPointId: source.runPointId && ids.get(source.runPointId),
    lighting: source.lighting && {
      switchPointId:
        source.lighting.switchPointId && ids.get(source.lighting.switchPointId),
      dimmer: source.lighting.dimmer && {
        ...source.lighting.dimmer,
        pointId: ids.get(source.lighting.dimmer.pointId) ?? '',
      },
    },
    cardRows: source.cardRows?.map((row) =>
      row.flatMap((id) => ids.get(id) ?? []),
    ),
  };
  const copies: Point[] = moved.map(
    ({ point, addressId, otherAddressIds }) => ({
      ...point,
      id: ids.get(point.id) ?? createId(),
      alarmTarget: copiedTarget(point.alarmTarget),
      equipmentId: equipment.id,
      addressId: addressId ?? point.addressId,
      feedbackPointId: point.feedbackPointId && ids.get(point.feedbackPointId),
      decode:
        point.decode.kind === 'bitCombo'
          ? {
              ...point.decode,
              otherAddressIds: otherAddressIds.map((id) => id ?? ''),
            }
          : point.decode,
    }),
  );
  return {
    data: {
      ...data,
      equipment: [...data.equipment, equipment],
      points: [...data.points, ...copies],
    },
    equipment,
    missing: [],
  };
}

/** 建議的位址位移：設備在主要區段使用的位址跨距，取整到 8 的倍數（常見每戶、每迴路 8 或 16 點）。 */
export function suggestedOffset(
  data: EquipmentData,
  equipmentId: string,
): number {
  const offsets = data.points
    .filter((item) => item.equipmentId === equipmentId)
    .flatMap((point) => {
      const address = data.addresses.find((a) => a.id === point.addressId);
      return address ? [address.offset] : [];
    });
  if (!offsets.length) return 1;
  const span = Math.max(...offsets) - Math.min(...offsets) + 1;
  return Math.ceil(span / 8) * 8;
}

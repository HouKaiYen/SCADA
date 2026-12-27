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
  const start = indexById(addresses).get(point.addressId);
  if (!start) return [undefined];
  if (point.decode.kind === 'bitCombo')
    return [
      start,
      ...point.decode.otherAddressIds.map((id) => indexById(addresses).get(id)),
    ];
  const count =
    point.decode.kind === 'number' ? wordsOf(point.decode.format) : 1;
  return Array.from({ length: count }, (_, index) =>
    addressAfter(addresses, start, index),
  );
}

export function pointsOnAddress(addressId: string, data: EquipmentData) {
  return data.points.filter((point) =>
    usedAddresses(point, data.addresses).some((item) => item?.id === addressId),
  );
}

/** 以此位址作為小數位或倍率來源的點位。 */
export function sourceUsers(addressId: string, data: EquipmentData) {
  return data.points.flatMap((point) => {
    if (point.decode.kind !== 'number') return [];
    const roles = [
      point.decode.decimalsSource === addressId ? '小數位來源' : '',
      point.decode.multiplierSource === addressId ? '放大倍率來源' : '',
    ].filter(Boolean);
    return roles.length ? [{ point, role: roles.join('、') }] : [];
  });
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

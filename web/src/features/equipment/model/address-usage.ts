import type { AddressUsage, UsedDecode } from '@/features/communication';
import { indexById } from './equipment-index';
import { pointsOnAddress, sourceUsers } from './point-usage';
import { type EquipmentData } from './equipment';

const emptyDecodes: readonly UsedDecode[] = [];

/** ② 位址表與模組狀態所需的點位使用情形。 */
export function addressUsage(data: EquipmentData): AddressUsage {
  const equipmentById = indexById(data.equipment);
  const addressesById = indexById(data.addresses);
  const boundByModule = new Map<string, number>();
  const decodesByAddress = new Map<string, UsedDecode[]>();
  for (const point of data.points) {
    const moduleId = addressesById.get(point.addressId)?.moduleId;
    if (moduleId)
      boundByModule.set(moduleId, (boundByModule.get(moduleId) ?? 0) + 1);
    if (point.decode.kind === 'number') {
      const decode: UsedDecode = {
        format: point.decode.format,
        lowWordFirst: point.decode.lowWordFirst,
        swapBytes: point.decode.swapBytes,
        pointName: point.pointName,
      };
      const list = decodesByAddress.get(point.addressId);
      if (list) list.push(decode);
      else decodesByAddress.set(point.addressId, [decode]);
    }
  }
  return {
    usersOf: (addressId) =>
      pointsOnAddress(addressId, data)
        .map((point) => {
          const part = point.addressId !== addressId ? '（後續字組）' : '';
          return `${equipmentById.get(point.equipmentId)?.name ?? ''}｜${point.pointName}${part}`;
        })
        .concat(
          sourceUsers(addressId, data).map(
            ({ point, role }) => `${point.pointName} 的${role}`,
          ),
        ),
    pointsOn: (addressId) => pointsOnAddress(addressId, data).length,
    boundTo: (moduleId) => boundByModule.get(moduleId) ?? 0,
    decodesOf: (addressId) => decodesByAddress.get(addressId) ?? emptyDecodes,
  };
}

import type { AddressUsage, UsedDecode } from '@/features/communication';
import { demoAddressReadings } from './demo-address-readings';
import { pointsOnAddress, sourceUsers, type EquipmentData } from './equipment';
import { demoReadFaults, demoReadings } from '../api/equipment-store';

/** ② 位址表與模組狀態所需的點位使用情形。 */
export function addressUsage(data: EquipmentData): AddressUsage {
  const equipmentName = (id: string) =>
    data.equipment.find((item) => item.id === id)?.name ?? '';
  const moduleOf = new Map(
    data.addresses.map((item) => [item.id, item.moduleId]),
  );
  return {
    usersOf: (addressId) =>
      pointsOnAddress(addressId, data)
        .map((point) => {
          const part = point.addressId !== addressId ? '（後續字組）' : '';
          return `${equipmentName(point.equipmentId)}｜${point.pointName}${part}`;
        })
        .concat(
          sourceUsers(addressId, data).map(
            ({ point, role }) => `${point.pointName} 的${role}`,
          ),
        ),
    pointsOn: (addressId) => pointsOnAddress(addressId, data).length,
    boundTo: (moduleId) =>
      data.points.filter((item) => moduleOf.get(item.addressId) === moduleId)
        .length,
    decodesOf: (addressId) =>
      data.points.flatMap((point): UsedDecode[] =>
        point.addressId === addressId && point.decode.kind === 'number'
          ? [
              {
                format: point.decode.format,
                lowWordFirst: point.decode.lowWordFirst,
                swapBytes: point.decode.swapBytes,
                pointName: point.pointName,
              },
            ]
          : [],
      ),
    // 預覽版示範：展開時臨時讀取模組所有位址（含未使用），正式版由後端診斷讀取
    readings: demoAddressReadings(data, demoReadings, demoReadFaults),
  };
}

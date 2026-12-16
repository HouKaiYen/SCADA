import {
  encodeRegisters,
  isBacnetArea,
  isBitArea,
  type AddressReading,
  type AddressReadings,
  type ReadFault,
} from '@/features/communication';
import type { EquipmentData } from './equipment';
import { liveValue, type LiveReadings } from './simulation';

/** 由位址 ID 產生固定的雜湊，讓未使用位址的示範讀值每次相同。 */
function hash(text: string) {
  let value = 0;
  for (const char of text) value = (value * 31 + char.charCodeAt(0)) >>> 0;
  return value;
}

/**
 * 預覽版的位址讀值：已綁點位的位址由示範工程值反推，未使用的位址為固定假值；
 * 模組離線時全部為讀取失敗，再套用指定的讀取失敗。正式版由後端診斷讀取取得。
 */
export function demoAddressReadings(
  data: EquipmentData,
  live: LiveReadings,
  faults: Readonly<Record<string, ReadFault>> = {},
): AddressReadings {
  const values = new Map<string, number>();
  const byPosition = new Map(
    data.addresses.map((item) => [
      `${item.moduleId}|${item.area}|${item.offset}`,
      item,
    ]),
  );
  const or = (addressId: string, value: number) =>
    values.set(addressId, (values.get(addressId) ?? 0) | value);

  for (const point of data.points) {
    const address = data.addresses.find((item) => item.id === point.addressId);
    if (!address) continue;
    const { decode } = point;
    const reading = liveValue(point, live);
    switch (decode.kind) {
      case 'bit':
        values.set(address.id, Number(reading ?? 0) === 1 ? 1 : 0);
        break;
      case 'registerBit':
        if (Number(reading ?? 0) === 1) or(address.id, 1 << decode.bit);
        break;
      case 'bitField':
        or(address.id, Number(reading ?? 0) << decode.startBit);
        break;
      case 'codeMap':
        or(address.id, Number(reading ?? decode.codes[0]?.code ?? 0));
        break;
      case 'analog':
        values.set(address.id, Number(reading ?? 0));
        break;
      case 'bitPair': {
        const [first = '0', second = '0'] = String(reading ?? '00');
        values.set(address.id, first === '1' ? 1 : 0);
        values.set(decode.secondAddressId, second === '1' ? 1 : 0);
        break;
      }
      case 'number':
        // 沒有示範讀值時以固定的假工程值代替，換算表才有內容可對照
        encodeRegisters(
          Number(reading ?? (hash(point.id) % 5000) / 10),
          decode,
        ).forEach((word, index) => {
          const target = byPosition.get(
            `${address.moduleId}|${address.area}|${address.offset + index}`,
          );
          if (target) values.set(target.id, word);
        });
        break;
    }
  }

  const online = new Map(data.modules.map((item) => [item.id, item.online]));
  return Object.fromEntries(
    data.addresses.map((item): [string, AddressReading] => {
      const fault =
        online.get(item.moduleId) === false
          ? ({ kind: 'offline' } as const)
          : faults[item.id];
      if (fault) return [item.id, { fault }];
      const known = values.get(item.id);
      if (known !== undefined) return [item.id, { value: known }];
      const seed = hash(item.id);
      const value =
        isBitArea(item.area) || isBacnetArea(item.area)
          ? seed % 2
          : seed % 4 === 0
            ? seed & 0xff
            : 0;
      return [item.id, { value }];
    }),
  );
}

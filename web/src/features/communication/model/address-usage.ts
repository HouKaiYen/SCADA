import type { AddressSource } from './address';
import type { AddressReadings, ByteOrder } from './address-readings';
import { aggregateStatus, type LinkStatus } from './communication';
import type { RegisterFormat } from './register-format';

/** 點位目前使用的型別與順序，在換算表中框起來。 */
export type UsedDecode = ByteOrder & {
  readonly format: RegisterFormat;
  readonly pointName: string;
};

/**
 * 位址被點位使用的情形。點位屬於上層的設備，由頁面依點位資料提供，
 * 通訊只定義所需的資訊。
 */
export type AddressUsage = {
  /** 使用此位址的說明，例如「冰水主機｜出水溫度」「溫度 的小數位來源」；空陣列為未使用 */
  readonly usersOf: (addressId: string) => readonly string[];
  /** 使用此位址的點位數（含數值型別的後續字組） */
  readonly pointsOn: (addressId: string) => number;
  /** 起始位址在此模組的點位數 */
  readonly boundTo: (moduleId: string) => number;
  /** 以數值解碼此位址的點位 */
  readonly decodesOf: (addressId: string) => readonly UsedDecode[];
  /** 位址的原始讀值 */
  readonly readings: AddressReadings;
};

/** 模組的連線狀態：依模組是否在線與綁定的點位數。 */
export function moduleStatus(
  module: AddressSource,
  usage: AddressUsage,
): LinkStatus {
  // 伺服器已彙總通訊狀態時直接使用
  if ('status' in module && module.status) return module.status;
  const count = usage.boundTo(module.id);
  return aggregateStatus([
    module.online ? { good: count, lost: 0 } : { good: 0, lost: count },
  ]);
}

import type { Address, AddressSource } from './address';

/** ② 編輯的通訊資料：通訊模組（含 BACnet 設備）與其通訊位址。 */
export type CommunicationData = {
  readonly modules: AddressSource[];
  readonly addresses: Address[];
};

// 通訊的樣式：只用 class 而未引用組件的畫面也經此載入
import './components/address.css';
import './components/communication.css';

export { communicationQuery, readingsKey } from './api/communication-queries';
export {
  bacnetPart,
  modbusPart,
  syncModbus,
  type ModbusState,
} from './api/communication-source';
export {
  loadCommunicationData,
  saveBacnetData,
} from './api/communication-data-store';
export { applyModbusState, loadConnections } from './api/communication-store';
export { CommunicationGate } from './components/CommunicationGate';
export { DiagnosticReadingsProvider } from './components/DiagnosticReadings';
export { BacnetDevices } from './components/BacnetDevices';
export { ConnectionForm } from './components/ConnectionForm';
export { ModuleOptions } from './components/ModuleOptions';
export { ModuleSection } from './components/ModuleSection';
export {
  type AddressReading,
  type AddressReadings,
} from './model/address-readings';
export {
  type AddressUsage,
  moduleStatus,
  type UsedDecode,
} from './model/address-usage';
export {
  addressRef,
  type Area,
  areaNames,
  type BacnetDevice,
  canWrite,
  formatRef,
  type Address,
  type AddressSource,
  isBacnet,
  isBitArea,
  isRegister,
  type ModbusArea,
  type CommunicationModule,
  modulesOf,
  sortAddresses,
} from './model/address';
export {
  type BacnetArea,
  isBacnetArea,
  objectTypeOf,
  objectTypes,
} from './model/bacnet-objects';
export { type CommunicationData } from './model/communication-data';
export {
  aggregateStatus,
  connectionLabel,
  defaultRetries,
  defaultTimeoutMs,
  formatSerial,
  type LinkStatus,
  type ModbusConnection,
  toConnection,
  withTiming,
} from './model/communication';
export { moduleSource } from './model/module-source';
export {
  convertAllFormats,
  convertedText,
  decodeBcd,
  decodeNumber,
  type DecodeStep,
  explainRegisters,
  minus,
  parseRawValue,
  rawHex,
  sampleRegisters,
} from './model/number-decode';
export {
  defaultConversion,
  formats,
  isBcd,
  type NumberConversion,
  type RegisterFormat,
  wordsOf,
} from './model/register-format';
export { CommunicationStatusPage } from './components/CommunicationStatusPage';

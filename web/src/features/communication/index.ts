// 通訊的樣式：只用 class 而未引用組件的畫面也經此載入
import './components/address.css';
import './components/communication.css';

export {
  communicationQuery,
  readingsKey,
  segmentReadingsQuery,
} from './api/communication-queries';
export { type SegmentReading } from './api/module-readings-source';
export { syncBacnet } from './api/bacnet-source';
export { syncModbus } from './api/communication-source';
export {
  useModuleTemplateLibrary,
  type StoredModuleTemplate,
} from './api/module-template-library';
export {
  applyCommunicationState,
  loadCommunicationData,
  loadConnections,
} from './api/communication-store';
export { CommunicationGate } from './components/CommunicationGate';
export { DiagnosticReadingsProvider } from './components/DiagnosticReadings';
export { BacnetDevices } from './components/BacnetDevices';
export { ConnectionForm } from './components/ConnectionForm';
export { ModuleOptions } from './components/ModuleOptions';
export { useModuleDraft } from './components/use-module-draft';
export { ModuleFields } from './components/ModuleFields';
export { ModuleFormRow } from './components/ModuleFormRow';
export { ModuleSection, type NewModuleProps } from './components/ModuleSection';
export {
  moduleBlocks,
  moduleDraft,
  moduleValues,
  validateModule,
  type ModuleDraft,
  type ModuleErrors,
  type ModuleValues,
} from './model/module-form';
export { faultText } from './model/address-readings';
export {
  type AddressUsage,
  moduleStatus,
  type UsedDecode,
} from './model/address-usage';
export {
  addressRef,
  type Area,
  areaNames,
  canWrite,
  formatRef,
  type Address,
  type AddressSource,
  isBacnet,
  isBitArea,
  isRegister,
  type ModbusArea,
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
export { changedNotes, withNotes } from './model/address-notes';
export {
  downloadModuleTemplate,
  moduleTemplateOf,
  parseModuleTemplate,
  serializeModuleTemplate,
  type ModuleTemplate,
  type TemplateAddress,
} from './model/module-template-file';
export {
  aggregateStatus,
  countsOf,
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
  hex4,
  parseRawValue,
  rawHex,
  sampleRegisters,
} from './model/number-decode';
export {
  defaultConversion,
  isFloat,
  formats,
  isBcd,
  isDecimals,
  type NumberConversion,
  type RegisterFormat,
  wordsOf,
} from './model/register-format';
export { CommunicationStatusPage } from './components/CommunicationStatusPage';

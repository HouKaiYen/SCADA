import type { DeviceReadings } from '@/features/equipment/api/device-readings';
import type { DeviceCommands } from '@/features/equipment/hooks/use-device-commands';
import type {
  EquipmentData,
  Point,
} from '@/features/equipment/model/equipment';

/** 一台設備的控制項共用的資料與操作。 */
export type ControlContext = {
  data: EquipmentData;
  /** 同一台設備的全部點位，實際值由此查找 */
  points: readonly Point[];
  readings: DeviceReadings;
  commands: DeviceCommands;
  /** 由自動連動控制的點位，停用手動開關 */
  linkedPointId?: string;
};

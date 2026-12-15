import {
  connectionLabel,
  type ModbusConnection,
} from '@/features/communication/communication';
import { isBacnet, type IoModule } from './io';

/**
 * 點位位址的來源說明：模組名稱加上通訊位置。
 * Modbus TCP 為「名稱（IP:連接埠 · Slave ID）」，RTU 以序列埠代替 IP，BACnet/IP 為「名稱（IP:連接埠）」。
 */
export function moduleSource(
  module: IoModule | undefined,
  connections: readonly ModbusConnection[],
): string {
  if (!module) return '';
  if (isBacnet(module))
    return `${module.name}（${module.host}:${module.port}）`;
  const connection = connections.find(({ id }) => id === module.connectionId);
  const where = connection ? `${connectionLabel(connection)} · ` : '';
  return `${module.name}（${where}Slave ${module.unitId}）`;
}

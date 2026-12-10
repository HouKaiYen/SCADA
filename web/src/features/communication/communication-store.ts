import type { BacnetEndpoint, ModbusConnection } from './communication';

const connectionsKey = 'scada-preview-connections';

/** 預覽示範資料；正式版由 `/api/acquisition/connections` 提供。 */
const demoConnections: readonly ModbusConnection[] = [
  {
    id: 'demo-gateway-b1',
    name: 'B1 弱電盤',
    transport: 'tcp',
    host: '192.168.10.20',
    port: 502,
    devices: [],
  },
  {
    id: 'demo-io-3f',
    name: '3F 弱電箱',
    transport: 'tcp',
    host: '192.168.10.31',
    port: 502,
    devices: [],
  },
  {
    id: 'demo-rtu-com3',
    name: '水泵控制盤',
    transport: 'rtu',
    serialPort: 'COM3',
    baudRate: 9600,
    dataBits: 8,
    parity: 'none',
    stopBits: 1,
    devices: [],
  },
];

/** BACnet/IP 位址屬於設備，於 ③ 設定；此處為唯讀示範資料。 */
export const demoBacnetEndpoints: readonly BacnetEndpoint[] = [
  {
    id: 'facp-01',
    name: '消防受信總機 FACP-01',
    address: '192.168.20.31',
    port: 47808,
    good: 12,
    lost: 0,
  },
  {
    id: 'el-01',
    name: '客梯 EL-01',
    address: '192.168.20.40',
    port: 47808,
    good: 0,
    lost: 0,
  },
];

export function loadConnections(): ModbusConnection[] {
  try {
    const value = localStorage.getItem(connectionsKey);
    if (value === null) return [...demoConnections];
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed)
      ? (parsed as ModbusConnection[])
      : [...demoConnections];
  } catch {
    return [...demoConnections];
  }
}

export function saveConnections(connections: readonly ModbusConnection[]) {
  localStorage.setItem(connectionsKey, JSON.stringify(connections));
}

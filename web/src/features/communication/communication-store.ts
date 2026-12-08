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
    devices: [
      { id: 'ahu-01', name: '空調箱 AHU-01', unitId: 1, good: 6, lost: 0 },
      { id: 'ef-01', name: '排風機 EF-01', unitId: 2, good: 3, lost: 0 },
      { id: 'mdb-01', name: '主配電盤 MDB-01', unitId: 10, good: 8, lost: 0 },
    ],
  },
  {
    id: 'demo-io-3f',
    name: '3F 弱電箱',
    transport: 'tcp',
    host: '192.168.10.31',
    port: 502,
    devices: [
      { id: 'io-3f', name: '遠端 IO 模組 IO-3F', unitId: 1, good: 16, lost: 0 },
    ],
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
    devices: [
      { id: 'wt-01', name: '地下蓄水池 WT-01', unitId: 1, good: 2, lost: 0 },
      { id: 'pump-02', name: '揚水泵 P-02', unitId: 2, good: 0, lost: 4 },
    ],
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

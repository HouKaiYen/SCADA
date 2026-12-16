import type { ModbusConnection } from '../model/communication';

const connectionsKey = 'scada-preview-connections';

/** 預覽示範資料；正式版由 `/api/acquisition/connections` 提供。 */
const demoConnections: readonly ModbusConnection[] = [
  {
    id: 'demo-gateway-b1',
    transport: 'tcp',
    host: '192.168.10.20',
    port: 502,
    devices: [],
  },
  {
    id: 'demo-io-3f',
    transport: 'tcp',
    host: '192.168.10.31',
    port: 502,
    devices: [],
  },
  {
    id: 'demo-rtu-com3',
    transport: 'rtu',
    serialPort: 'COM3',
    baudRate: 9600,
    dataBits: 8,
    parity: 'none',
    stopBits: 1,
    devices: [],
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

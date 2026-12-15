import { describe, expect, it } from 'vitest';
import type { ModbusConnection } from '@/features/communication/communication';
import { moduleSource } from './module-source';

const connections = [
  {
    id: 'tcp',
    transport: 'tcp',
    host: '192.168.10.20',
    port: 502,
    devices: [],
  },
  {
    id: 'rtu',
    transport: 'rtu',
    serialPort: 'COM3',
    baudRate: 9600,
    parity: 'none',
    stopBits: 1,
    devices: [],
  },
] as unknown as ModbusConnection[];

describe('點位位址的來源說明', () => {
  it('Modbus TCP 顯示 IP、連接埠與 Slave ID', () => {
    expect(
      moduleSource(
        {
          id: 'm',
          connectionId: 'tcp',
          name: '永大 SEBA 電梯 1',
          unitId: 40,
          online: true,
        },
        connections,
      ),
    ).toBe('永大 SEBA 電梯 1（192.168.10.20:502 · Slave 40）');
  });

  it('Modbus RTU 以序列埠代替 IP', () => {
    expect(
      moduleSource(
        {
          id: 'm',
          connectionId: 'rtu',
          name: '揚水泵控制器',
          unitId: 2,
          online: true,
        },
        connections,
      ),
    ).toBe('揚水泵控制器（COM3 · Slave 2）');
  });

  it('BACnet/IP 顯示 IP 與連接埠', () => {
    expect(
      moduleSource(
        {
          id: 'b',
          protocol: 'bacnetIp',
          name: '冰水主機 CH-01',
          host: '192.168.20.11',
          port: 47808,
          online: true,
        },
        connections,
      ),
    ).toBe('冰水主機 CH-01（192.168.20.11:47808）');
  });
});

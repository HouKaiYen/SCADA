import { describe, expect, it } from 'vitest';
import {
  aggregateStatus,
  connectionLabel,
  formatSerial,
  validateConnection,
  type ConnectionDraft,
  type ModbusConnection,
} from './communication';

const tcp = (id: string, host: string, port: number): ModbusConnection => ({
  id,
  transport: 'tcp',
  host,
  port,
  devices: [],
});

const rtu = (id: string, serialPort: string): ModbusConnection => ({
  id,
  transport: 'rtu',
  serialPort,
  baudRate: 9600,
  dataBits: 8,
  parity: 'none',
  stopBits: 1,
  devices: [],
});

const tcpDraft = (patch: Partial<ConnectionDraft> = {}): ConnectionDraft => ({
  transport: 'tcp',
  host: '192.168.10.20',
  port: '502',
  serialPort: '',
  baudRate: '9600',
  parity: 'none',
  stopBits: '1',
  ...patch,
});

const rtuDraft = (patch: Partial<ConnectionDraft> = {}) =>
  tcpDraft({ transport: 'rtu', serialPort: 'COM3', ...patch });

describe('validateConnection', () => {
  it('合法的 TCP 與 RTU 沒有錯誤', () => {
    expect(validateConnection(tcpDraft(), [])).toEqual({});
    expect(validateConnection(rtuDraft(), [])).toEqual({});
  });

  it('TCP IP 不可空白、連接埠須為 1–65535', () => {
    expect(validateConnection(tcpDraft({ host: '' }), []).host).toBeDefined();
    for (const port of ['0', '65536', 'abc', '1.5'])
      expect(validateConnection(tcpDraft({ port }), []).port).toBeDefined();
  });

  it('TCP IP 與連接埠組合不可重複，忽略大小寫，編輯自己不算重複', () => {
    const existing = [tcp('a', 'GW.local', 502)];
    expect(
      validateConnection(tcpDraft({ host: 'gw.local' }), existing).host,
    ).toBe('gw.local:502 已被其他連線使用');
    expect(
      validateConnection(tcpDraft({ host: 'gw.local' }), existing, existing[0])
        .host,
    ).toBeUndefined();
  });

  it('RTU 序列埠須為 COM{n} 且不可重複', () => {
    expect(
      validateConnection(rtuDraft({ serialPort: 'COM0' }), []).serialPort,
    ).toBeDefined();
    expect(
      validateConnection(rtuDraft({ serialPort: 'com3' }), [rtu('b', 'COM3')])
        .serialPort,
    ).toBe('COM3 已被其他連線使用');
  });

  it('RTU 鮑率須為正整數，同位元與停止位元須為允許值', () => {
    expect(
      validateConnection(rtuDraft({ baudRate: '0' }), []).baudRate,
    ).toBeDefined();
    expect(
      validateConnection(rtuDraft({ parity: 'mark' }), []).parity,
    ).toBeDefined();
    expect(
      validateConnection(rtuDraft({ stopBits: '3' }), []).stopBits,
    ).toBeDefined();
  });

  it('編輯時不可變更通訊類型', () => {
    const original = tcp('a', 'gw', 502);
    expect(validateConnection(rtuDraft(), [original], original).transport).toBe(
      '建立後不可變更通訊類型',
    );
  });
});

describe('connectionLabel', () => {
  it('TCP 以 IP 與連接埠、RTU 以序列埠辨識連線', () => {
    expect(connectionLabel(tcp('a', '192.168.10.20', 502))).toBe(
      '192.168.10.20:502',
    );
    expect(connectionLabel(rtu('b', 'COM3'))).toBe('COM3');
  });
});

describe('aggregateStatus', () => {
  it('依點位品質彙總', () => {
    expect(aggregateStatus([])).toBe('noData');
    expect(aggregateStatus([{ good: 3, lost: 0 }])).toBe('online');
    expect(aggregateStatus([{ good: 0, lost: 2 }])).toBe('offline');
    expect(
      aggregateStatus([
        { good: 2, lost: 0 },
        { good: 0, lost: 2 },
      ]),
    ).toBe('partial');
    expect(aggregateStatus([{ good: 0, lost: 0 }])).toBe('noData');
  });
});

describe('formatSerial', () => {
  it('以鮑率與 8N1 形式表示串列參數', () => {
    expect(formatSerial({ baudRate: 9600, parity: 'none', stopBits: 1 })).toBe(
      '9600 8N1',
    );
    expect(formatSerial({ baudRate: 19200, parity: 'even', stopBits: 2 })).toBe(
      '19200 8E2',
    );
  });
});
